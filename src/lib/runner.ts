// Runs syncs in the background on the server and reports where things stand, for the page and the
// API routes. One sync at a time per server process.

import { db, getMeta } from "./db";
import { syncAll, isStale, type SyncProgress, type SyncResult } from "./sync";
import { UpClient, UpError, type UpErrorKind } from "./up/client";

interface RunnerState {
  running: boolean;
  progress: SyncProgress | null;
  lastResult: SyncResult | null;
  lastError: { kind: UpErrorKind | "unknown"; message: string; at: string } | null;
}

const g = globalThis as unknown as { __moneyRunner?: RunnerState };
const state = (g.__moneyRunner ??= { running: false, progress: null, lastResult: null, lastError: null });

function client(): UpClient {
  return new UpClient({ token: process.env.UP_API_TOKEN });
}

export function tokenConfigured(): boolean {
  return Boolean(process.env.UP_API_TOKEN?.trim());
}

/** Starts a sync unless one is already running. Returns straight away. */
export function startSync(): boolean {
  if (state.running) return false;
  let c: UpClient;
  try {
    c = client();
  } catch (err) {
    recordError(err);
    return false;
  }
  state.running = true;
  state.progress = null;
  void syncAll(db(), c, { onProgress: (p) => { state.progress = p; } })
    .then((result) => {
      state.lastResult = result;
      state.lastError = null;
    })
    .catch(recordError)
    .finally(() => { state.running = false; });
  return true;
}

/** Starts a sync if the data is more than 15 minutes old (PRD P0-2: sync on open). */
export function syncIfStale(): void {
  if (tokenConfigured() && !state.running && isStale(db())) startSync();
}

export async function testConnection(): Promise<{ ok: true } | { ok: false; kind: UpErrorKind | "unknown"; message: string }> {
  try {
    await client().ping();
    return { ok: true };
  } catch (err) {
    if (err instanceof UpError) return { ok: false, kind: err.kind, message: err.message };
    return { ok: false, kind: "unknown", message: "Something went wrong talking to Up." };
  }
}

export function status() {
  const d = db();
  const counts = d.prepare(`SELECT COUNT(*) AS transactions, MIN(created_at) AS oldest, MAX(created_at) AS newest,
    SUM(status = 'HELD') AS held FROM transactions`).get() as { transactions: number; oldest: string | null; newest: string | null; held: number | null };
  const accounts = d.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number };
  return {
    tokenConfigured: tokenConfigured(),
    running: state.running,
    progress: state.progress,
    lastSyncAt: getMeta(d, "last_sync_at"),
    lastError: state.lastError,
    accounts: accounts.n,
    transactions: counts.transactions,
    held: counts.held ?? 0,
    oldest: counts.oldest,
    newest: counts.newest,
  };
}

export type Status = ReturnType<typeof status>;

function recordError(err: unknown) {
  state.lastError = err instanceof UpError
    ? { kind: err.kind, message: err.message, at: new Date().toISOString() }
    : { kind: "unknown", message: "Sync failed unexpectedly.", at: new Date().toISOString() };
}
