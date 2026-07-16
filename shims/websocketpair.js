// Minimal reimplementation of Cloudflare Workers' WebSocketPair/accept() API.
// `serverSock` is the object zeus.js's application code actually talks to
// (addEventListener("message"/"close"/"error"), send(), close(), accept()).
// `clientSock` is only ever handed back inside `new Response(null, {status:101,
// webSocket: clientSock})`; server.js reads clientSock.__pairedServer to find
// the real serverSock and bridge it to the actual incoming `ws` connection.
class FakeSocket {
	constructor() {
		this.readyState = 0; // CONNECTING
		this.binaryType = "arraybuffer";
		this._listeners = {};
	}
	addEventListener(type, cb) {
		(this._listeners[type] ||= []).push(cb);
	}
	removeEventListener(type, cb) {
		if (!this._listeners[type]) return;
		this._listeners[type] = this._listeners[type].filter((f) => f !== cb);
	}
	_emit(type, evt = {}) {
		for (const cb of this._listeners[type] || []) {
			try {
				cb(evt);
			} catch (e) {}
		}
	}
	accept() {
		this.readyState = 1; // OPEN
	}
	send(data) {
		if (this._onSend) this._onSend(data);
	}
	close(code, reason) {
		this.readyState = 3; // CLOSED
		if (this._onClose) this._onClose(code, reason);
	}
}

export class WebSocketPair {
	constructor() {
		const client = new FakeSocket();
		const server = new FakeSocket();
		client.__pairedServer = server;
		this[0] = client;
		this[1] = server;
	}
}

export function installGlobalWebSocketPair() {
	globalThis.WebSocketPair = WebSocketPair;

	// Make `new Response(null, { status: 101, webSocket })` retain the
	// webSocket reference so server.js can pick it up (the spec-compliant
	// global Response silently drops unknown init keys).
	const NativeResponse = globalThis.Response;
	class ResponseWithSocket extends NativeResponse {
		constructor(body, init) {
			// The Fetch spec (and Node's undici implementation) rejects status
			// 101 outright, since it's a protocol-upgrade status, not a normal
			// response status. We never actually serialize this Response onto
			// the wire (server.js intercepts it before that), so it's safe to
			// construct a normal 200 Response underneath and just report 101
			// via an own property.
			if (init && init.status === 101) {
				const { status, webSocket, ...rest } = init;
				super(body, rest);
				Object.defineProperty(this, "status", { value: 101, configurable: true });
				this.webSocket = webSocket;
			} else {
				super(body, init);
				if (init && init.webSocket) this.webSocket = init.webSocket;
			}
		}
	}
	globalThis.Response = ResponseWithSocket;
}
