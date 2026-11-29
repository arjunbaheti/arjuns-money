// What counts as spending, and the totals built on it (PRD P0-3, P0-4, P0-5). Pure functions over
// plain rows, so every rule is tested.
//
// Spending = money out, by category. Refunds (money in that Up put in a category) reduce it.
// Not spending: transfers between your own Up accounts and round-ups (moving money, not spending
// it), interest and income. Money out that Up doesn't categorise still counts, in categories of its
// own so it's visible: payments to people, cash, other transfers out, and uncategorised.

export interface Tx {
  id: string;
  created_at: string;            // UTC ISO
  description: string;
  amount_cents: number;          // negative = money out
  status: string;
  transaction_type: string | null;
  transfer_account_id: string | null;
  category_id: string | null;
  parent_category_id: string | null;
  account_id: string;
}

export type Kind = "spend" | "income" | "transfer";

export interface Classified {
  kind: Kind;
  /** For spending: an Up category id, or one of ours (`x-…`). */
  categoryId: string | null;
  parentId: string | null;
}

export const OTHER_PARENT = "x-other";
export const SYNTHETIC_CATEGORIES: Record<string, string> = {
  "x-people": "Payments to people",
  "x-cash": "Cash",
  "x-transfers-out": "Other transfers out",
  "x-uncategorised": "Uncategorised",
  [OTHER_PARENT]: "Other",
};

const PEOPLE_TYPES = new Set(["Payment", "Pay Anyone", "Osko Payment", "Osko Payment Sent", "BPAY Payment"]);
const CASH_TYPES = new Set(["ATM Cash Out", "International ATM Cash Out", "ATM Operator Fee"]);
const INCOME_ONLY_TYPES = new Set(["Interest", "Bonus Payment", "Salary"]);

export function classify(t: Tx): Classified {
  // Moving money between your own accounts (Savers, round-ups) is never spending or income.
  if (t.transfer_account_id || t.transaction_type === "Round Up") return { kind: "transfer", categoryId: null, parentId: null };
  if (t.transaction_type && INCOME_ONLY_TYPES.has(t.transaction_type)) return { kind: "income", categoryId: null, parentId: null };

  if (t.amount_cents > 0) {
    // Money back into a spending category is a refund: it reduces that category.
    if (t.category_id) return { kind: "spend", categoryId: t.category_id, parentId: t.parent_category_id };
    if (t.transaction_type === "Refund") return { kind: "spend", categoryId: "x-uncategorised", parentId: OTHER_PARENT };
    return { kind: "income", categoryId: null, parentId: null };
  }

  if (t.category_id) return { kind: "spend", categoryId: t.category_id, parentId: t.parent_category_id };
  const type = t.transaction_type ?? "";
  const synthetic = PEOPLE_TYPES.has(type) ? "x-people"
    : CASH_TYPES.has(type) ? "x-cash"
    : type === "Transfer" ? "x-transfers-out"
    : "x-uncategorised";
  return { kind: "spend", categoryId: synthetic, parentId: OTHER_PARENT };
}

/** Spending in cents, positive = money out (a refund is negative). 0 for anything that isn't spending. */
export function spendCents(t: Tx, c = classify(t)): number {
  return c.kind === "spend" ? -t.amount_cents : 0;
}

// ---------- Dates (calendar months in the Mac's time zone) ----------

export interface LocalDay { year: number; month: number; day: number }

export function localDay(iso: string, timeZone?: string): LocalDay {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** "2026-11" */
export type MonthKey = string;
export const monthKey = (d: { year: number; month: number }): MonthKey => `${d.year}-${String(d.month).padStart(2, "0")}`;
export function parseMonth(key: MonthKey): { year: number; month: number } {
  const [year, month] = key.split("-").map(Number);
  return { year, month };
}
export function addMonths(key: MonthKey, n: number): MonthKey {
  const { year, month } = parseMonth(key);
  const i = year * 12 + (month - 1) + n;
  return monthKey({ year: Math.floor(i / 12), month: (i % 12) + 1 });
}
export function daysInMonth(key: MonthKey): number {
  const { year, month } = parseMonth(key);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
export function isValidMonth(key: string | undefined | null): key is MonthKey {
  return !!key && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
}

// ---------- Indexing ----------

export interface Item extends Tx {
  c: Classified;
  spend: number;                 // spendCents
  month: MonthKey;
  day: number;
}

/** Classify and date every transaction once. */
export function index(txs: Tx[], timeZone?: string): Item[] {
  return txs.map((t) => {
    const c = classify(t);
    const d = localDay(t.created_at, timeZone);
    return { ...t, c, spend: spendCents(t, c), month: monthKey(d), day: d.day };
  });
}

/** Items in a month, optionally only up to a day of the month (for like-for-like pacing). */
export function inMonth(items: Item[], month: MonthKey, uptoDay?: number): Item[] {
  return items.filter((i) => i.month === month && (uptoDay === undefined || i.day <= uptoDay));
}

export function totals(items: Item[]) {
  let spent = 0, income = 0;
  for (const i of items) {
    if (i.c.kind === "spend") spent += i.spend;
    else if (i.c.kind === "income") income += i.amount_cents;
  }
  return { spent, income, net: income - spent };
}

export function sumBy(items: Item[], key: (i: Item) => string | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) {
    if (i.c.kind !== "spend") continue;
    const k = key(i);
    if (k === null) continue;
    out.set(k, (out.get(k) ?? 0) + i.spend);
  }
  return out;
}

// ---------- The overview: this month against a typical month ----------

export const TYPICAL_MONTHS = 3;

export interface Comparison {
  month: MonthKey;
  /** Days of the month counted (today's day for the current month, else the whole month). */
  uptoDay: number;
  isCurrent: boolean;
  spent: number;
  income: number;
  net: number;
  /** Average spend of the previous 3 months over the same days (0 if there's no history). */
  typicalSpent: number;
  typicalMonths: number;
  byCategory: { id: string; parentId: string | null; spent: number; typical: number }[];
}

/**
 * This month vs the average of the 3 months before it, over the same days of the month: on the
 * 12th, compare with the 1st–12th of each previous month, not their whole months.
 */
export function compare(items: Item[], month: MonthKey, today: LocalDay): Comparison {
  const isCurrent = monthKey(today) === month;
  const uptoDay = isCurrent ? today.day : daysInMonth(month);
  const current = inMonth(items, month, uptoDay);
  const t = totals(current);

  const earliest = items.reduce<MonthKey | null>((min, i) => (min === null || i.month < min ? i.month : min), null);
  const previous: Item[][] = [];
  for (let k = 1; k <= TYPICAL_MONTHS; k++) {
    const m = addMonths(month, -k);
    if (earliest === null || m < earliest) break;   // don't average in months before the history starts
    const cutoff = isCurrent ? Math.min(uptoDay, daysInMonth(m)) : undefined;
    previous.push(inMonth(items, m, cutoff));
  }
  const avg = (n: number) => (previous.length ? Math.round(n / previous.length) : 0);
  const typicalSpent = avg(previous.reduce((s, p) => s + totals(p).spent, 0));

  const now = sumBy(current, (i) => i.c.categoryId);
  const before = new Map<string, number>();
  for (const p of previous) for (const [k, v] of sumBy(p, (i) => i.c.categoryId)) before.set(k, (before.get(k) ?? 0) + v);
  const parents = new Map<string, string | null>();
  for (const i of items) if (i.c.categoryId) parents.set(i.c.categoryId, i.c.parentId);
  const ids = new Set([...now.keys(), ...before.keys()]);
  const byCategory = [...ids]
    .map((id) => ({ id, parentId: parents.get(id) ?? null, spent: now.get(id) ?? 0, typical: avg(before.get(id) ?? 0) }))
    .sort((a, b) => b.spent - a.spent || b.typical - a.typical);

  return { month, uptoDay, isCurrent, ...t, typicalSpent, typicalMonths: previous.length, byCategory };
}

/** Running total of spending by day of the month (index 0 = day 1). */
export function cumulativeByDay(items: Item[], month: MonthKey, days = daysInMonth(month)): number[] {
  const perDay = new Array(days).fill(0);
  for (const i of inMonth(items, month)) if (i.c.kind === "spend" && i.day <= days) perDay[i.day - 1] += i.spend;
  let run = 0;
  return perDay.map((v) => (run += v));
}

/** The typical month's running total: the average of the previous months' running totals. */
export function typicalCumulative(items: Item[], month: MonthKey, months = TYPICAL_MONTHS): number[] {
  const days = daysInMonth(month);
  const earliest = items.reduce<MonthKey | null>((min, i) => (min === null || i.month < min ? i.month : min), null);
  const series: number[][] = [];
  for (let k = 1; k <= months; k++) {
    const m = addMonths(month, -k);
    if (earliest === null || m < earliest) break;
    const c = cumulativeByDay(items, m);
    // Shorter months hold their final total for the extra days.
    series.push(Array.from({ length: days }, (_, d) => c[Math.min(d, c.length - 1)]));
  }
  if (!series.length) return [];
  return Array.from({ length: days }, (_, d) => Math.round(series.reduce((s, c) => s + c[d], 0) / series.length));
}

/** Spending per month for the 12 months ending at `endMonth`, optionally for one category or parent. */
export function monthlyTrend(items: Item[], endMonth: MonthKey, filter?: (i: Item) => boolean, months = 12) {
  const keys = Array.from({ length: months }, (_, k) => addMonths(endMonth, k - months + 1));
  const totalsByMonth = new Map(keys.map((k) => [k, 0]));
  for (const i of items) {
    if (i.c.kind !== "spend" || !totalsByMonth.has(i.month) || (filter && !filter(i))) continue;
    totalsByMonth.set(i.month, totalsByMonth.get(i.month)! + i.spend);
  }
  return keys.map((month) => ({ month, spent: totalsByMonth.get(month)! }));
}

/** Merchants by spend in a set of items (Up's cleaned-up description groups the stores). */
export function merchants(items: Item[]) {
  const counts = new Map<string, number>();
  for (const i of items) if (i.c.kind === "spend") counts.set(i.description, (counts.get(i.description) ?? 0) + 1);
  return [...sumBy(items, (i) => i.description)]
    .map(([name, spent]) => ({ name, spent, count: counts.get(name) ?? 0 }))
    .sort((a, b) => b.spent - a.spent);
}
