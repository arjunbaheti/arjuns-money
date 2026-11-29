import { describe, expect, it } from "vitest";
import {
  classify, spendCents, index, compare, totals, inMonth, cumulativeByDay, typicalCumulative, monthlyTrend,
  merchants, addMonths, daysInMonth, localDay, type Tx,
} from "@/lib/spending";

const TZ = "Australia/Sydney";
let n = 0;
function t(over: Partial<Tx> & { amount: number; date?: string }): Tx {
  return {
    id: `t${n++}`,
    created_at: new Date(over.date ?? "2026-11-05T12:00:00+11:00").toISOString(),
    description: over.description ?? "Test Shop",
    amount_cents: over.amount,
    status: over.status ?? "SETTLED",
    transaction_type: over.transaction_type ?? "Purchase",
    transfer_account_id: over.transfer_account_id ?? null,
    category_id: over.category_id === undefined ? "groceries" : over.category_id,
    parent_category_id: over.parent_category_id === undefined ? "home" : over.parent_category_id,
    account_id: "acc",
  };
}

describe("what counts as spending (P0-3)", () => {
  it("counts a categorised purchase in its category", () => {
    const c = classify(t({ amount: -4500 }));
    expect(c).toEqual({ kind: "spend", categoryId: "groceries", parentId: "home" });
    expect(spendCents(t({ amount: -4500 }))).toBe(4500);
  });

  it("does not count moving $500 to a Saver, or round-ups", () => {
    expect(classify(t({ amount: -50000, transfer_account_id: "saver", category_id: null, transaction_type: "Transfer" })).kind).toBe("transfer");
    expect(classify(t({ amount: -37, transaction_type: "Round Up", category_id: null })).kind).toBe("transfer");
  });

  it("treats salary, interest and money received as income", () => {
    for (const type of ["Salary", "Interest", "Osko Payment Received", "Direct Credit"]) {
      expect(classify(t({ amount: 10000, transaction_type: type, category_id: null })).kind).toBe("income");
    }
  });

  it("lets a refund reduce its category, so a full refund nets to zero", () => {
    const items = index([t({ amount: -6000, category_id: "clothing" }), t({ amount: 6000, category_id: "clothing", transaction_type: "Refund" })], TZ);
    expect(totals(items).spent).toBe(0);
  });

  it("puts uncategorised money out into visible categories of its own", () => {
    const cat = (type: string) => classify(t({ amount: -1000, transaction_type: type, category_id: null, parent_category_id: null })).categoryId;
    expect(cat("Payment")).toBe("x-people");
    expect(cat("Pay Anyone")).toBe("x-people");
    expect(cat("ATM Cash Out")).toBe("x-cash");
    expect(cat("Transfer")).toBe("x-transfers-out");
    expect(cat("Purchase")).toBe("x-uncategorised");
  });
});

describe("months and dates", () => {
  it("uses the local calendar day, not UTC", () => {
    // 10:30 pm UTC on the 31st is the 1st of the next month in Sydney.
    expect(localDay("2026-10-31T22:30:00.000Z", TZ)).toEqual({ year: 2026, month: 11, day: 1 });
  });

  it("does month arithmetic across years", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-11", 2)).toBe("2027-01");
    expect(daysInMonth("2028-02")).toBe(29);
  });
});

describe("this month vs a typical month (P0-4)", () => {
  const history = index([
    // Three previous months: $100 on the 5th and $300 on the 20th each.
    ...["2026-08", "2026-09", "2026-10"].flatMap((m) => [
      t({ amount: -10000, date: `${m}-05T12:00:00+10:00` }),
      t({ amount: -30000, date: `${m}-20T12:00:00+10:00`, category_id: "restaurants-and-cafes", parent_category_id: "good-life" }),
    ]),
    // This month so far (today is the 12th): $250 on the 3rd.
    t({ amount: -25000, date: "2026-11-03T12:00:00+11:00" }),
    t({ amount: 500000, date: "2026-11-01T09:00:00+11:00", transaction_type: "Salary", category_id: null }),
  ], TZ);

  it("compares against the same days of the previous 3 months, not their whole months", () => {
    const c = compare(history, "2026-11", { year: 2026, month: 11, day: 12 });
    expect(c.isCurrent).toBe(true);
    expect(c.uptoDay).toBe(12);
    expect(c.spent).toBe(25000);
    expect(c.typicalSpent).toBe(10000);   // only the $100 on the 5th falls before the 12th
    expect(c.income).toBe(500000);
    expect(c.net).toBe(475000);
  });

  it("compares a past month in full", () => {
    const c = compare(history, "2026-10", { year: 2026, month: 11, day: 12 });
    expect(c.isCurrent).toBe(false);
    expect(c.spent).toBe(40000);
    expect(c.typicalSpent).toBe(40000);   // only Aug and Sep exist before October: averaged over 2
    expect(c.typicalMonths).toBe(2);
  });

  it("breaks spending down by category with each one's typical amount", () => {
    const c = compare(history, "2026-11", { year: 2026, month: 11, day: 30 });
    expect(c.byCategory.find((x) => x.id === "groceries")).toMatchObject({ spent: 25000, typical: 10000 });
    expect(c.byCategory.find((x) => x.id === "restaurants-and-cafes")).toMatchObject({ spent: 0, typical: 30000 });
  });

  it("builds running totals by day, and a typical curve to compare with", () => {
    const run = cumulativeByDay(history, "2026-11");
    expect(run).toHaveLength(30);
    expect(run[1]).toBe(0);
    expect(run[2]).toBe(25000);
    expect(run[29]).toBe(25000);
    const typical = typicalCumulative(history, "2026-11");
    expect(typical[4]).toBe(10000);
    expect(typical[19]).toBe(40000);
  });
});

describe("breakdowns (P0-5)", () => {
  const items = index([
    t({ amount: -1000, description: "Woolworths", date: "2026-11-02T12:00:00+11:00" }),
    t({ amount: -2500, description: "Woolworths", date: "2026-11-09T12:00:00+11:00" }),
    t({ amount: -4000, description: "Coles", date: "2026-11-10T12:00:00+11:00" }),
    t({ amount: -9999, description: "Saver", transfer_account_id: "saver", category_id: null, date: "2026-11-10T12:00:00+11:00" }),
    t({ amount: -700, description: "Woolworths", date: "2026-10-02T12:00:00+11:00" }),
  ], TZ);

  it("groups merchants and leaves transfers out", () => {
    expect(merchants(inMonth(items, "2026-11"))).toEqual([
      { name: "Coles", spent: 4000, count: 1 },
      { name: "Woolworths", spent: 3500, count: 2 },
    ]);
  });

  it("gives 12 months of trend ending at the chosen month", () => {
    const trend = monthlyTrend(items, "2026-11");
    expect(trend).toHaveLength(12);
    expect(trend.at(-1)).toEqual({ month: "2026-11", spent: 7500 });
    expect(trend.at(-2)).toEqual({ month: "2026-10", spent: 700 });
    expect(trend[0].month).toBe("2025-12");
  });

  it("makes every total equal the sum of the transactions behind it", () => {
    const nov = inMonth(items, "2026-11");
    const sumOfRows = nov.filter((i) => i.c.kind === "spend").reduce((s, i) => s + i.spend, 0);
    expect(totals(nov).spent).toBe(sumOfRows);
    expect(merchants(nov).reduce((s, m) => s + m.spent, 0)).toBe(sumOfRows);
  });
});
