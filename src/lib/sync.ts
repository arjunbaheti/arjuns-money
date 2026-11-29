// Pulls accounts, categories and transactions from Up into the local database (PRD P0-2).
//
// First sync: the full history, newest first (so the current month is usable first).
// Later syncs: everything created since 14 days before the last sync. That window catches held
// transactions that settled (same id, so the row is updated, never duplicated) and holds that were
// cancelled (a HELD row inside the window that Up no longer returns is deleted).

import type { DB } from "./db";
import { getMeta, setMeta } from "./db";
import type { UpAccount, UpCategory, UpTransaction, Page } from "./up/types";
import { UpClient, UpError } from "./up/client";

export const RESYNC_WINDOW_DAYS = 14;
export const STALE_AFTER_MS = 15 * 60 * 1000;

export interface SyncProgress {
  kind: "full" | "incremental";
  transactionsSeen: number;
  /** Oldest transaction date reached so far (full syncs walk back in time). */
  reachedBack: string | null;
}

export interface SyncResult extends SyncProgress {
  removedHolds: number;
  requests: number;
}

export function transactionRow(t: UpTransaction) {
  const a = t.attributes;
  const r = t.relationships;
  return {
    id: t.id,
    account_id: r.account.data?.id ?? "",
    status: a.status,
    description: a.description,
    raw_text: a.rawText,
    message: a.message,
    amount_cents: a.amount.valueInBaseUnits,
    currency: a.amount.currencyCode,
    foreign_amount_cents: a.foreignAmount?.valueInBaseUnits ?? null,
    foreign_currency: a.foreignAmount?.currencyCode ?? null,
    round_up_cents: a.roundUp?.amount.valueInBaseUnits ?? null,
    cashback_cents: a.cashback?.amount.valueInBaseUnits ?? null,
    category_id: r.category.data?.id ?? null,
    parent_category_id: r.parentCategory?.data?.id ?? null,
    transfer_account_id: r.transferAccount.data?.id ?? null,
    transaction_type: a.transactionType ?? null,
    is_categorizable: a.isCategorizable ? 1 : 0,
    card_method: a.cardPurchaseMethod?.method ?? null,
    // Stored in UTC so dates compare correctly as text; the raw JSON keeps Up's local offset.
    created_at: new Date(a.createdAt).toISOString(),
    settled_at: a.settledAt ? new Date(a.settledAt).toISOString() : null,
    raw: JSON.stringify(t),
  };
}

const UPSERT_TX = `
INSERT INTO transactions (id, account_id, status, description, raw_text, message, amount_cents, currency,
  foreign_amount_cents, foreign_currency, round_up_cents, cashback_cents, category_id, parent_category_id,
  transfer_account_id, transaction_type, is_categorizable, card_method, created_at, settled_at, raw)
VALUES (@id, @account_id, @status, @description, @raw_text, @message, @amount_cents, @currency,
  @foreign_amount_cents, @foreign_currency, @round_up_cents, @cashback_cents, @category_id, @parent_category_id,
  @transfer_account_id, @transaction_type, @is_categorizable, @card_method, @created_at, @settled_at, @raw)
ON CONFLICT(id) DO UPDATE SET
  account_id = excluded.account_id, status = excluded.status, description = excluded.description,
  raw_text = excluded.raw_text, message = excluded.message, amount_cents = excluded.amount_cents,
  currency = excluded.currency, foreign_amount_cents = excluded.foreign_amount_cents,
  foreign_currency = excluded.foreign_currency, round_up_cents = excluded.round_up_cents,
  cashback_cents = excluded.cashback_cents, category_id = excluded.category_id,
  parent_category_id = excluded.parent_category_id, transfer_account_id = excluded.transfer_account_id,
  transaction_type = excluded.transaction_type, is_categorizable = excluded.is_categorizable,
  card_method = excluded.card_method, created_at = excluded.created_at, settled_at = excluded.settled_at,
  raw = excluded.raw`;

export async function syncAll(
  db: DB,
  client: UpClient,
  opts: { now?: Date; onProgress?: (p: SyncProgress) => void } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const lastFull = getMeta(db, "last_full_sync_at");
  const lastSync = getMeta(db, "last_sync_at");
  const kind: SyncProgress["kind"] = lastFull && lastSync ? "incremental" : "full";
  const since = kind === "incremental"
    ? new Date(new Date(lastSync!).getTime() - RESYNC_WINDOW_DAYS * 86_400_000)
    : null;

  let requests = 0;
  const logId = db.prepare("INSERT INTO sync_log (started_at, kind) VALUES (?, ?)").run(now.toISOString(), kind).lastInsertRowid;
  const progress: SyncProgress = { kind, transactionsSeen: 0, reachedBack: null };

  try {
    // Accounts
    const upsertAccount = db.prepare(`
      INSERT INTO accounts (id, name, type, ownership, balance_cents, currency, created_at, raw)
      VALUES (@id, @name, @type, @ownership, @balance_cents, @currency, @created_at, @raw)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, ownership = excluded.ownership,
        balance_cents = excluded.balance_cents, currency = excluded.currency, raw = excluded.raw`);
    await client.paginate<UpAccount>("/accounts?page%5Bsize%5D=100", (items) => {
      requests++;
      for (const a of items) {
        upsertAccount.run({
          id: a.id, name: a.attributes.displayName, type: a.attributes.accountType,
          ownership: a.attributes.ownershipType, balance_cents: a.attributes.balance.valueInBaseUnits,
          currency: a.attributes.balance.currencyCode, created_at: a.attributes.createdAt, raw: JSON.stringify(a),
        });
      }
    });

    // Categories (Up returns them all in one response)
    const cats = await client.get<Page<UpCategory>>("/categories");
    requests++;
    const upsertCategory = db.prepare(`INSERT INTO categories (id, name, parent_id) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, parent_id = excluded.parent_id`);
    db.transaction(() => {
      for (const c of cats.data) upsertCategory.run(c.id, c.attributes.name, c.relationships.parent.data?.id ?? null);
    })();

    // Transactions
    const upsertTx = db.prepare(UPSERT_TX);
    const seen = new Set<string>();
    let path = "/transactions?page%5Bsize%5D=100";
    if (since) path += "&filter%5Bsince%5D=" + encodeURIComponent(since.toISOString());
    await client.paginate<UpTransaction>(path, (items) => {
      requests++;
      db.transaction(() => {
        for (const t of items) {
          const row = transactionRow(t);
          upsertTx.run(row);
          seen.add(t.id);
          if (!progress.reachedBack || row.created_at < progress.reachedBack) progress.reachedBack = row.created_at;
        }
      })();
      progress.transactionsSeen += items.length;
      opts.onProgress?.({ ...progress });
    });

    // Holds Up no longer returns inside the window were cancelled (or replaced): remove them.
    const holds = (since
      ? db.prepare("SELECT id FROM transactions WHERE status = 'HELD' AND created_at >= ?").all(since.toISOString())
      : db.prepare("SELECT id FROM transactions WHERE status = 'HELD'").all()) as { id: string }[];
    const gone = holds.filter((h) => !seen.has(h.id));
    const del = db.prepare("DELETE FROM transactions WHERE id = ?");
    db.transaction(() => { for (const h of gone) del.run(h.id); })();

    setMeta(db, "last_sync_at", now.toISOString());
    if (kind === "full") setMeta(db, "last_full_sync_at", now.toISOString());
    db.prepare(`UPDATE sync_log SET finished_at = ?, ok = 1, transactions_seen = ?, requests = ?, rate_limit_remaining = ?
      WHERE id = ?`).run(new Date().toISOString(), progress.transactionsSeen, requests, client.rateLimitRemaining, logId);
    return { ...progress, removedHolds: gone.length, requests };
  } catch (err) {
    const kindOfError = err instanceof UpError ? err.kind : "unknown";
    db.prepare("UPDATE sync_log SET finished_at = ?, ok = 0, error = ?, transactions_seen = ?, requests = ? WHERE id = ?")
      .run(new Date().toISOString(), kindOfError, progress.transactionsSeen, requests, logId);
    throw err;
  }
}

export function isStale(db: DB, now = new Date()): boolean {
  const last = getMeta(db, "last_sync_at");
  return !last || now.getTime() - new Date(last).getTime() > STALE_AFTER_MS;
}
