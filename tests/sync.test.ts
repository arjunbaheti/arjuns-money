import { describe, expect, it } from "vitest";
import { openDatabase, getMeta } from "@/lib/db";
import { syncAll, transactionRow, isStale } from "@/lib/sync";
import { UpClient } from "@/lib/up/client";
import { accountsPage, categoriesPage, fakeUp, tx } from "./fixtures";
import type { UpTransaction } from "@/lib/up/types";

function upServing(pages: UpTransaction[][]) {
  return fakeUp((url) => {
    if (url.includes("/accounts")) return { body: accountsPage };
    if (url.includes("/categories")) return { body: categoriesPage };
    const i = Number(new URL(url).searchParams.get("p") ?? 0);
    const next = i + 1 < pages.length ? `https://api.up.com.au/api/v1/transactions?p=${i + 1}` : null;
    return { body: { data: pages[i] ?? [], links: { prev: null, next } } };
  });
}

const count = (db: ReturnType<typeof openDatabase>) =>
  (db.prepare("SELECT COUNT(*) AS n FROM transactions").get() as { n: number }).n;

describe("transactionRow", () => {
  it("keeps money in integer cents and dates in UTC", () => {
    const row = transactionRow(tx("t1", { cents: -1999, created: "2026-11-01T09:30:00+11:00" }));
    expect(row.amount_cents).toBe(-1999);
    expect(row.created_at).toBe("2026-10-31T22:30:00.000Z");
    expect(row.category_id).toBe("restaurants-and-cafes");
  });

  it("marks transfers between your own accounts", () => {
    expect(transactionRow(tx("t2", { transferTo: "acc-saver", category: null })).transfer_account_id).toBe("acc-saver");
  });
});

describe("syncAll", () => {
  it("does a full sync across pages on the first run", async () => {
    const db = openDatabase(":memory:");
    const up = upServing([[tx("a"), tx("b")], [tx("c")]]);
    const result = await syncAll(db, new UpClient({ token: "t", fetch: up.fetch }), { now: new Date("2026-11-29T00:00:00Z") });
    expect(result.kind).toBe("full");
    expect(result.transactionsSeen).toBe(3);
    expect(count(db)).toBe(3);
    expect(getMeta(db, "last_full_sync_at")).toBe("2026-11-29T00:00:00.000Z");
    const log = db.prepare("SELECT ok, error FROM sync_log").get() as { ok: number; error: string | null };
    expect(log).toEqual({ ok: 1, error: null });
  });

  it("updates a held transaction when it settles at a different amount, never double-counting", async () => {
    const db = openDatabase(":memory:");
    await syncAll(db, new UpClient({ token: "t", fetch: upServing([[tx("h", { status: "HELD", cents: -5000 })]]).fetch }),
      { now: new Date("2026-11-02T00:00:00Z") });
    const later = upServing([[tx("h", { status: "SETTLED", cents: -4750 })]]);
    const result = await syncAll(db, new UpClient({ token: "t", fetch: later.fetch }), { now: new Date("2026-11-03T00:00:00Z") });
    expect(result.kind).toBe("incremental");
    expect(count(db)).toBe(1);
    expect(db.prepare("SELECT status, amount_cents FROM transactions").get()).toEqual({ status: "SETTLED", amount_cents: -4750 });
  });

  it("asks only for the last 14 days before the previous sync once a full sync is done", async () => {
    const db = openDatabase(":memory:");
    await syncAll(db, new UpClient({ token: "t", fetch: upServing([[tx("a")]]).fetch }), { now: new Date("2026-11-20T00:00:00Z") });
    const up = upServing([[]]);
    await syncAll(db, new UpClient({ token: "t", fetch: up.fetch }), { now: new Date("2026-11-29T00:00:00Z") });
    const txCall = up.calls.find((c) => c.url.includes("/transactions"))!;
    expect(decodeURIComponent(txCall.url)).toContain("filter[since]=2026-11-06T00:00:00.000Z");
  });

  it("removes a hold that Up no longer returns (cancelled), but keeps settled history", async () => {
    const db = openDatabase(":memory:");
    await syncAll(db, new UpClient({ token: "t", fetch: upServing([[
      tx("hold", { status: "HELD", created: "2026-11-25T10:00:00+11:00" }),
      tx("old", { created: "2026-10-01T10:00:00+10:00" }),
    ]]).fetch }), { now: new Date("2026-11-26T00:00:00Z") });
    const result = await syncAll(db, new UpClient({ token: "t", fetch: upServing([[]]).fetch }), { now: new Date("2026-11-27T00:00:00Z") });
    expect(result.removedHolds).toBe(1);
    expect(db.prepare("SELECT id FROM transactions").all()).toEqual([{ id: "old" }]);
  });

  it("records a failed sync without losing existing data", async () => {
    const db = openDatabase(":memory:");
    await syncAll(db, new UpClient({ token: "t", fetch: upServing([[tx("a")]]).fetch }));
    const broken = fakeUp(() => ({ status: 401 }));
    await expect(syncAll(db, new UpClient({ token: "t", fetch: broken.fetch }))).rejects.toMatchObject({ kind: "invalid-token" });
    expect(count(db)).toBe(1);
    const last = db.prepare("SELECT ok, error FROM sync_log ORDER BY id DESC LIMIT 1").get();
    expect(last).toEqual({ ok: 0, error: "invalid-token" });
  });

  it("is stale with no sync or after 15 minutes", () => {
    const db = openDatabase(":memory:");
    expect(isStale(db)).toBe(true);
    db.prepare("INSERT INTO meta (key, value) VALUES ('last_sync_at', ?)").run("2026-11-29T00:00:00.000Z");
    expect(isStale(db, new Date("2026-11-29T00:10:00Z"))).toBe(false);
    expect(isStale(db, new Date("2026-11-29T00:16:00Z"))).toBe(true);
  });
});
