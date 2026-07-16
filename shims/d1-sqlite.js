// Mimics Cloudflare D1's API (prepare().bind().first()/.all()/.run()) on top
// of a local SQLite file via better-sqlite3, so zeus.js's env.DB.* calls work
// completely unchanged.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export function createD1(dbPath) {
	const dir = path.dirname(dbPath);
	if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

	const raw = new Database(dbPath);
	raw.pragma("journal_mode = WAL");
	raw.pragma("busy_timeout = 5000");

	class Statement {
		constructor(sql) {
			this.sql = sql;
			this.params = [];
		}
		bind(...args) {
			this.params = args;
			return this;
		}
		async first() {
			const row = raw.prepare(this.sql).get(...this.params);
			return row === undefined ? null : row;
		}
		async all() {
			const results = raw.prepare(this.sql).all(...this.params);
			return { results };
		}
		async run() {
			const info = raw.prepare(this.sql).run(...this.params);
			return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
		}
	}

	return {
		prepare(sql) {
			return new Statement(sql);
		},
		_raw: raw,
	};
}
