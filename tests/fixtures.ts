// Made-up Up API responses for tests. No real data, ever.
import type { UpTransaction } from "@/lib/up/types";

export function tx(id: string, over: {
  status?: "HELD" | "SETTLED"; cents?: number; created?: string; description?: string;
  category?: string | null; transferTo?: string | null; account?: string;
} = {}): UpTransaction {
  const cents = over.cents ?? -1250;
  return {
    type: "transactions",
    id,
    attributes: {
      status: over.status ?? "SETTLED",
      rawText: null,
      description: over.description ?? "Test Cafe",
      message: null,
      isCategorizable: true,
      amount: { currencyCode: "AUD", value: (cents / 100).toFixed(2), valueInBaseUnits: cents },
      foreignAmount: null,
      roundUp: null,
      cashback: null,
      cardPurchaseMethod: { method: "CARD_PIN", cardNumberSuffix: "0000" },
      transactionType: "Purchase",
      settledAt: over.status === "HELD" ? null : (over.created ?? "2026-11-01T10:00:00+11:00"),
      createdAt: over.created ?? "2026-11-01T10:00:00+11:00",
    },
    relationships: {
      account: { data: { type: "accounts", id: over.account ?? "acc-spending" } },
      transferAccount: { data: over.transferTo ? { type: "accounts", id: over.transferTo } : null },
      category: { data: over.category === null ? null : { type: "categories", id: over.category ?? "restaurants-and-cafes" } },
      parentCategory: { data: { type: "categories", id: "good-life" } },
    },
  };
}

export const accountsPage = {
  data: [{
    type: "accounts", id: "acc-spending",
    attributes: { displayName: "Spending", accountType: "TRANSACTIONAL", ownershipType: "INDIVIDUAL",
      balance: { currencyCode: "AUD", value: "100.00", valueInBaseUnits: 10000 }, createdAt: "2024-01-01T00:00:00+11:00" },
  }],
  links: { prev: null, next: null },
};

export const categoriesPage = {
  data: [
    { type: "categories", id: "good-life", attributes: { name: "Good Life" }, relationships: { parent: { data: null } } },
    { type: "categories", id: "restaurants-and-cafes", attributes: { name: "Restaurants & Cafes" },
      relationships: { parent: { data: { type: "categories", id: "good-life" } } } },
  ],
};

/** A fake fetch that serves canned JSON by URL, and records every request. */
export function fakeUp(routes: (url: string) => { status?: number; body?: unknown; headers?: Record<string, string> }) {
  const calls: { url: string; auth: string | null }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    const r = routes(url);
    return new Response(JSON.stringify(r.body ?? {}), {
      status: r.status ?? 200,
      headers: { "content-type": "application/json", ...(r.headers ?? {}) },
    });
  }) as typeof fetch;
  return { fetch: f, calls };
}
