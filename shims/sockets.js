// Replaces Cloudflare Workers' `cloudflare:sockets` connect() API with a
// Node.js net.Socket wrapped in Web Streams, matching the same shape:
//   { readable, writable, opened, closed, close() }
import net from "node:net";
import { Duplex } from "node:stream";

export function connect({ hostname, port }) {
	const sock = net.connect({ host: hostname, port, allowHalfOpen: true });
	sock.setNoDelay(true);

	let resolveOpened, rejectOpened;
	const opened = new Promise((res, rej) => {
		resolveOpened = res;
		rejectOpened = rej;
	});
	let resolveClosed;
	const closed = new Promise((res) => {
		resolveClosed = res;
	});

	sock.once("connect", () => resolveOpened({ localAddress: sock.localAddress, remoteAddress: `${hostname}:${port}` }));
	sock.once("error", (err) => rejectOpened(err));
	sock.once("close", () => resolveClosed());

	// Avoid unhandled 'error' event crashes; opened/readable/writable already surface errors.
	sock.on("error", () => {});

	const { readable, writable } = Duplex.toWeb(sock);

	return {
		readable,
		writable,
		opened,
		closed,
		close() {
			try {
				sock.destroy();
			} catch (e) {}
		},
	};
}
