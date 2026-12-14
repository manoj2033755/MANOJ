import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = import.meta.dir;
const DATA_DIR = join(DIR, "data");
mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(process.env.DATABASE_FILE || join(DATA_DIR, "resource-hub.sqlite"), {
  create: true,
});

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec(readFileSync(join(DIR, "schema.sql"), "utf8"));

export function log(userId, listingId, action, note = "") {
  db.query("INSERT INTO activities (user_id, listing_id, action, note) VALUES (?, ?, ?, ?)").run(
    userId ?? null,
    listingId ?? null,
    action,
    note
  );
}
