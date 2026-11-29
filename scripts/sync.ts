// `npm run sync`: sync from the command line and print a summary (counts only, never transaction details).
import { openDatabase, DEFAULT_DB_FILE } from "../src/lib/db";
import { syncAll } from "../src/lib/sync";
import { UpClient, UpError } from "../src/lib/up/client";

try { process.loadEnvFile(".env"); } catch { /* no .env: UpClient explains */ }

const started = Date.now();
try {
  const db = openDatabase(process.env.MONEY_DB_FILE ?? DEFAULT_DB_FILE);
  const client = new UpClient({ token: process.env.UP_API_TOKEN });
  let lastPrint = 0;
  const result = await syncAll(db, client, {
    onProgress: (p) => {
      if (Date.now() - lastPrint > 2000) {
        lastPrint = Date.now();
        console.log(`  ${p.kind}: ${p.transactionsSeen} transactions, back to ${p.reachedBack?.slice(0, 7) ?? "…"}`);
      }
    },
  });
  console.log(`Done (${result.kind}) in ${((Date.now() - started) / 1000).toFixed(1)} s: ${result.transactionsSeen} transactions, ` +
    `${result.requests} requests, ${result.removedHolds} cancelled holds removed, rate limit remaining ${client.rateLimitRemaining}.`);
} catch (err) {
  console.error(err instanceof UpError ? `Sync failed (${err.kind}): ${err.message}` : "Sync failed.");
  process.exitCode = 1;
}
