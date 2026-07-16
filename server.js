import http from "node:http";
import { WebSocketServer } from "ws";
import { installGlobalWebSocketPair } from "./shims/websocketpair.js";
import { createD1 } from "./shims/d1-sqlite.js";

installGlobalWebSocketPair(); // must run before zeus.js is imported
const worker = (await import("./zeus.js")).default;

const PORT = process.env.PORT || 8080;
const DB_PATH = process.env.DB_PATH || "/data/prestige.db";

const db = createD1(DB_PATH);
const env = { DB: db };

function makeCtx() {
	return {
		waitUntil(promise) {
			Promise.resolve(promise).catch(() => {});
		},
		passThroughOnException() {},
	};
}

function baseUrlFor(req) {
	const proto = req.headers["x-forwarded-proto"] || "http";
	const host = req.headers.host || `localhost:${PORT}`;
	return `${proto}://${host}`;
}

function clientIp(req) {
	const xff = req.headers["x-forwarded-for"];
	if (xff) return xff.split(",")[0].trim();
	return req.socket.remoteAddress || "unknown";
}

async function toWebRequest(req) {
	const url = new URL(req.url, baseUrlFor(req));
	const headers = new Headers();
	for (const [k, v] of Object.entries(req.headers)) {
		if (v === undefined) continue;
		headers.set(k, Array.isArray(v) ? v.join(", ") : v);
	}
	// zeus.js reads CF-Connecting-IP for per-IP limits; map it from the real client IP.
	headers.set("CF-Connecting-IP", clientIp(req));

	let body;
	if (req.method !== "GET" && req.method !== "HEAD") {
		const chunks = [];
		for await (const chunk of req) chunks.push(chunk);
		if (chunks.length) body = Buffer.concat(chunks);
	}

	return new Request(url, { method: req.method, headers, body });
}

async function sendWebResponse(response, res) {
	const headers = {};
	for (const [k, v] of response.headers) headers[k] = v;
	res.writeHead(response.status, headers);
	if (!response.body) return res.end();
	const buf = Buffer.from(await response.arrayBuffer());
	res.end(buf);
}

const server = http.createServer(async (req, res) => {
	try {
		const request = await toWebRequest(req);
		const response = await worker.fetch(request, env, makeCtx());
		await sendWebResponse(response, res);
	} catch (err) {
		console.error("Request error:", err);
		res.writeHead(500, { "Content-Type": "text/plain" });
		res.end("Internal Server Error");
	}
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", async (req, socket, head) => {
	try {
		const request = await toWebRequest(req);
		const response = await worker.fetch(request, env, makeCtx());

		if (response.status !== 101 || !response.webSocket) {
			socket.destroy();
			return;
		}

		const serverSock = response.webSocket.__pairedServer;

		wss.handleUpgrade(req, socket, head, (rawWs) => {
			rawWs.binaryType = "arraybuffer";

			serverSock._onSend = (data) => {
				if (rawWs.readyState === rawWs.OPEN) rawWs.send(data);
			};
			serverSock._onClose = (code, reason) => {
				try {
					rawWs.close(code, reason);
				} catch (e) {}
			};

			rawWs.on("message", (data) => {
				serverSock._emit("message", { data });
			});
			rawWs.on("close", (code, reason) => {
				serverSock._emit("close", { code, reason: reason?.toString?.() });
			});
			rawWs.on("error", (error) => {
				serverSock._emit("error", { error });
			});

			serverSock.accept();
			serverSock._emit("open", {});
		});
	} catch (err) {
		console.error("WebSocket upgrade error:", err);
		try {
			socket.destroy();
		} catch (e) {}
	}
});

server.listen(PORT, () => {
	console.log(`Prestige Panel (Railway) listening on port ${PORT}`);
	console.log(`SQLite DB path: ${DB_PATH}`);
});
