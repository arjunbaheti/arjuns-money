# Arjun's Money: Product Requirements Document

**Status:** Draft v1 · **Date:** 29 Nov 2026 · **Owner:** Arjun Baheti

A personal finance web app that runs locally on a Mac, reads accounts and transactions from **Up Bank** through its official API (personal access token), and answers two questions: *where is my money going?* and *am I on track this month?*

---

## Problem Statement

Up's app is good at single transactions, but bad at the bigger picture. Its built-in categories don't show trends over several months, how this month compares with a normal month, or which merchants quietly take the most money. Without that picture, spending decisions are made by feel, and overspending is noticed at the end of the month (or in a low balance), when it's too late to change course. Spreadsheet exports fix this for a week, then stop being updated because the upkeep is manual.

**Who:** one person (Arjun), with an Up account and Savers, checking finances casually, a few times a week.
**Cost of not solving it:** money keeps leaking into categories and merchants nobody chose to prioritise, and savings happen by accident instead of by plan.

## Goals

1. **See the whole picture in under 10 seconds.** Opening the app shows this month's spending, how it compares with a typical month, and the top categories, without any clicks.
2. **Know where every dollar went.** At least 95% of spending (by value) in the last 90 days is categorised, using Up's categories plus the app's own rules.
3. **Stay inside budgets.** Budgets are set for the main categories, and at least 3 of the first 4 months end with total spending inside the overall budget.
4. **Zero upkeep.** Data stays current with one click (or automatically on open). There are no exports, no CSVs and no manual entry.
5. **Private by design.** The API token and all transaction data stay on this Mac; nothing is sent to any service other than Up's own API.

## Non-Goals

1. **Moving money.** The app never transfers, pays or changes anything at Up beyond optional categories and tags (see P1). *Why:* Up's API is read-mostly by design, and a dashboard should never be able to cost money.
2. **Other banks or cards.** Up only in v1. *Why:* almost all spending flows through Up; aggregating other banks needs a third-party data provider (CDR), which is a separate, much bigger project.
3. **Investments, net worth, super and tax.** *Why:* different questions; they dilute the "where did it go this month" focus.
4. **Hosting it online or a mobile app.** *Why:* local-only keeps the token and data on one machine and removes the need for auth, servers and security reviews. Phone access is a P2.
5. **Financial advice.** Insights are descriptive ("you spent 40% more on eating out than usual"), never recommendations about products. *Why:* scope and responsibility.

## User Stories

**Understanding spending**
- As Arjun, I want to open the app and see this month's spending against a typical month, so that I know at a glance whether this month is normal.
- As Arjun, I want spending broken down by category and by merchant, so that I can see what actually takes my money.
- As Arjun, I want to see a category's trend over the last 6–12 months, so that I can tell a one-off from a habit.
- As Arjun, I want to click any number and see the transactions behind it, so that I can trust and explain the totals.
- As Arjun, I want transfers between my own accounts (Savers, round-ups) left out of spending, so that moving money to savings doesn't look like spending it.
- As Arjun, I want refunds to reduce the category they belong to, so that a returned purchase doesn't count as spent.

**Budgeting**
- As Arjun, I want to set a monthly budget per category (and overall), so that I decide in advance where money should go.
- As Arjun, I want to see how much of each budget is left and how fast I'm using it, so that I can slow down before I go over, not after.
- As Arjun, I want an early warning when a category is on pace to exceed its budget, so that I have time to change course.
- As Arjun, I want a suggested starting budget based on my last 3 months, so that setting up budgets takes minutes, not an evening.

**Keeping data right**
- As Arjun, I want uncategorised or wrongly categorised transactions surfaced, so that the totals reflect reality.
- As Arjun, I want rules like "anything from 'Uber Eats' is Takeaway", so that I fix a merchant once, not every week.

**Edge cases**
- As Arjun, if my token is missing, wrong or revoked, I want a clear message telling me how to fix it, not a blank page.
- As Arjun, if Up's API is down or rate-limits me, I want to keep seeing my last synced data with its sync time.
- As Arjun, on first run with years of history, I want a progress indicator while it syncs, and the app usable as soon as the recent months are in.
- As Arjun, I want pending (held) transactions shown but marked, and replaced cleanly when they settle at a different amount.

## Requirements

### Must-Have (P0)

**P0-1 · Connect to Up**
- The token is read from a local `.env` file (`UP_API_TOKEN`), which is git-ignored; the app never displays it, logs it or sends it anywhere except `api.up.com.au`.
- A "Test connection" check calls Up's `/util/ping` and shows OK or a specific error (missing, invalid or revoked token, or no network).
- [ ] Given no token, the app shows setup steps (where to get one in the Up app, where to put it) instead of the dashboard.
- [ ] Given an invalid token, it shows "Up rejected this token" and keeps any previously synced data.
- [ ] The repo never contains a token: `.env` is ignored and `.env.example` holds a placeholder only.

**P0-2 · Sync and local storage**
- Accounts, categories and transactions are pulled from Up into a local SQLite database, following Up's cursor pagination (`links.next`, 100 per page).
- First sync fetches full history, newest first, so the current month is ready first. Later syncs fetch from shortly before the last sync (to catch held → settled changes), and update existing rows by transaction ID.
- [ ] Opening the app triggers a background sync if the last one was over 15 minutes ago; a "Sync now" button does it on demand and shows the last sync time.
- [ ] A transaction that settles at a different amount replaces the held one; it is never double-counted.
- [ ] If Up returns an error or rate-limits, the app backs off, keeps existing data and shows when the last good sync was.

**P0-3 · What counts as spending**
- Spending = outgoing card and payment transactions. **Excluded:** transfers between the user's own Up accounts (transactions with a `transferAccount`), round-ups to Savers, and interest. Incoming money (salary, transfers in) is income, not negative spending.
- Refunds (positive amounts in a spending category) reduce that category's total.
- [ ] Given $500 moved from Spending to a Saver, monthly spending does not change.
- [ ] Given a $60 purchase refunded in full, the category's total for that month is $0 from that merchant.
- [ ] Every total on screen equals the sum of the transactions listed behind it (checked by tests).

**P0-4 · Overview (home)**
- This month so far: total spent, income, and net. Compared with the average of the previous 3 months at the same point in the month (day-of-month pacing, not full months).
- Top categories this month with their share and change vs typical.
- [ ] Loads in under 1 second from local data, with no network needed.
- [ ] Month picker to view any past month the same way.

**P0-5 · Category and merchant breakdown**
- Spending by Up category (parent and child), by merchant, for a chosen month or range.
- A trend chart per category over the last 12 months.
- [ ] Clicking any category, merchant or bar lists the transactions behind it, with date, merchant, amount and account.
- [ ] Merchants are grouped by Up's cleaned-up description (e.g. all "Woolworths" stores together).

**P0-6 · Budgets**
- Monthly budget per category, plus an optional overall budget, stored locally.
- Each budget shows spent, left, and pace: "on track", "ahead of pace" (spending faster than the month is passing), or "over".
- "Suggest budgets" fills each category with its 3-month average, rounded, for editing.
- [ ] Given a $400 eating-out budget, $300 spent and day 12 of 30, the budget shows "ahead of pace" with $100 left.
- [ ] Budgets carry over to the next month unchanged unless edited; past months keep the budgets they had.

**P0-7 · Fixing categories**
- A "Needs attention" list: uncategorised spending and transactions Up couldn't categorise.
- Local rules: "merchant contains X → category Y", applied to past and future transactions. Local overrides never change data at Up (writing back is P1).
- [ ] Given a rule for "Uber Eats → Takeaway", every past and future Uber Eats transaction is counted in Takeaway.

### Nice-to-Have (P1)

- **Recurring and subscriptions.** Detects charges that repeat monthly or yearly from the same merchant for a similar amount; lists them with next expected date and yearly cost. *Accept:* a monthly charge seen 3 months running is listed; one that stops is flagged "may have ended".
- **Write categories back to Up.** Optionally apply a rule's category to Up itself (Up allows re-categorising via the API), so the Up app agrees. Off by default.
- **Savers view.** Balances and growth of each Saver over time; money saved per month.
- **Weekly digest.** A short summary each Monday: last week's spend vs usual, budgets at risk.
- **Search.** Find any transaction by merchant, amount or note.

### Future Considerations (P2)

- **Phone access.** A read-only view on the phone. Design the data layer so a hosted or synced version is possible later, but don't build it now.
- **Real-time updates.** Up's webhooks need a public URL; possible if this is ever hosted.
- **Other accounts.** Keep the "source" of a transaction abstract (an Up account today) so a second bank could be added.
- **Up tags.** Use Up's tags (e.g. "holiday") as an extra lens for trips and projects.
- **Forecasting.** End-of-month projection from pace and recurring charges.

## Success Metrics

Measured from the app's own local data. Evaluate at **2 weeks** (leading) and **4 months** (lagging).

**Leading indicators** (after 2 weeks)

| Metric | Success | Stretch | How measured |
| --- | --- | --- | --- |
| Opens per week | 3+ | 5+ | Local open log |
| Spending categorised (by value, last 90 days) | 95% | 99% | Share of spend with a category after rules |
| Budgets set | 5+ categories plus overall | All spending categories | Budgets table |
| Sync reliability | No failed syncs left unresolved for over a day | Zero failures | Sync log |

**Lagging indicators** (after 4 months)

| Metric | Success |
| --- | --- |
| Months inside the overall budget | 3 of 4 |
| Spending in the top "leak" category (chosen in month 1) | Down 15% vs its 3-month baseline |
| Still in use | Opened in at least 3 weeks of every month |
| Gut check | "I know where my money goes" is true without opening the Up app (self-reported) |

## Open Questions

| # | Question | Owner | Blocking? |
| --- | --- | --- | --- |
| 1 | ~~What are Up's rate limits in practice for a full-history sync?~~ **Answered 29 Nov 2026:** about 1,000 requests per window; a multi-year full history takes only tens of requests (about half a minute). Not a constraint. | Engineering (spike, Milestone 1) | Closed |
| 2 | Are Up's categories detailed enough, or do we need custom categories on top (e.g. splitting "Groceries" from "Convenience")? | Arjun, after 2 weeks of use | Non-blocking |
| 3 | Should salary day, not calendar month, define "this month"? (Pay cycles make month-to-date misleading.) | Arjun | Non-blocking (calendar month first) |
| 4 | Should the local database be encrypted at rest, or is FileVault on the Mac enough? | Engineering / Arjun | Non-blocking |
| 5 | Are 2Up (joint) accounts in scope, and how should shared spending count? | Arjun | Non-blocking (excluded until answered) |
| 6 | How should payments to people ("Pay Anyone", Osko payments out) and ATM cash withdrawals count? Up leaves them uncategorised. **Default chosen 29 Nov 2026:** counted as spending in their own categories (Payments to people, Cash, Other transfers out). | Arjun | Non-blocking (rules can change in Milestone 4) |

## Timeline Considerations

- **No hard deadlines.** Personal tool, built a milestone at a time, each ending in something usable.
- **Dependency:** an Up personal access token (from the Up app or api.up.com.au), added locally by the user.
- **Spike first:** sync a full history against the real API at the start of Milestone 1 to settle the rate-limit and data-shape questions before building on it.

**Phasing**

1. **Connect and sync.** Project setup, token handling, full and incremental sync into SQLite, a raw transactions table. Gate: P0-1, P0-2.
2. **Overview and breakdowns.** Spending rules, home overview, category and merchant views with drill-down. Gate: P0-3, P0-4, P0-5.
3. **Budgets.** Budgets, pacing, suggested budgets. Gate: P0-6.
4. **Fix categories.** Needs-attention list and merchant rules. Gate: P0-7, then two weeks of use.
5. **P1s,** starting with recurring/subscription detection.

## Appendix: Technical approach and risks

- **Stack:** Next.js (App Router, TypeScript) run locally with `npm run dev`/`start`; route handlers talk to Up server-side so the token never reaches the browser. SQLite via `better-sqlite3`. Charts with Recharts. No third-party data services.
- **Up API:** `https://api.up.com.au/api/v1`, `Authorization: Bearer <token>`. Endpoints used: `/util/ping`, `/accounts`, `/categories`, `/transactions` (with `filter[since]`, `filter[until]`, `page[size]`), and later `PATCH /transactions/{id}/relationships/category` (P1). Amounts use `valueInBaseUnits` (cents, integers) to avoid floating-point errors.
- **Privacy:** binds to `localhost` only; `.env` and the database file are git-ignored; nothing about the user's finances is committed, including test fixtures (tests use made-up data).

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Transfers or round-ups counted as spending | Totals wrong; trust lost | Explicit spending rules (P0-3) with tests for each transaction type |
| Held transactions settle at a different amount | Double counting | Upsert by transaction ID; resync a trailing window |
| Token leaks via the public repo | Someone reads your bank data | `.env` ignored, `.env.example` only, a pre-commit check for token-shaped strings |
| Up changes its categories or API | Breaks sync | Store raw API responses alongside parsed fields; handle unknown categories gracefully |
