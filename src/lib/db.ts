// The local SQLite database: everything synced from Up lives here, in data/money.db (git-ignored).
// Money is stored as integer cents. Each row also keeps Up's raw JSON, so new fields can be used
// later without a full resync.

import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,            -- SAVER, TRANSACTIONAL, HOME_LOAN
  ownership TEXT NOT NULL,       -- INDIVIDUAL, JOINT
  balance_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  created_at TEXT NOT NULL,
  raw TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  status TEXT NOT NULL,          -- HELD, SETTLED
  description TEXT NOT NULL,
  raw_text TEXT,
  message TEXT,
  amount_cents INTEGER NOT NULL, -- negative = money out
  currency TEXT NOT NULL,
  foreign_amount_cents INTEGER,
  foreign_currency TEXT,
  round_up_cents INTEGER,
  cashback_cents INTEGER,
  category_id TEXT,
  parent_category_id TEXT,
  transfer_account_id TEXT,      -- set for transfers between your own Up accounts
  transaction_type TEXT,
  is_categorizable INTEGER NOT NULL,
  card_method TEXT,
  created_at TEXT NOT NULL,
  settled_at TEXT,
  raw TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tx_created ON transactions(created_at);
CREATE INDEX IF NOT EXISTS tx_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS tx_category ON transactions(category_id);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  kind TEXT NOT NULL,            -- full, incremental
  ok INTEGER,
  error TEXT,                    -- error kind only, never response bodies
  transactions_seen INTEGER,
  requests INTEGER,
  rate_limit_remaining INTEGER
);
`;

export function openDatabase(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}

export const DEFAULT_DB_FILE = path.join(process.cwd(), "data", "money.db");

// One connection per server process (Next.js dev reloads modules, so keep it on globalThis).
const g = globalThis as unknown as { __moneyDb?: DB };
export function db(): DB {
  g.__moneyDb ??= openDatabase(process.env.MONEY_DB_FILE ?? DEFAULT_DB_FILE);
  return g.__moneyDb;
}

export function getMeta(d: DB, key: string): string | null {
  const row = d.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setMeta(d: DB, key: string, value: string): void {
  d.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
