# Arjun's Money

Local-only personal finance web app for Up Bank. Answers "where is my money going?" and "am I on track
this month?" from transactions synced through Up's API.

**Read `PRD.md` first.** It is the source of truth for scope (P0 / P1 / P2), acceptance criteria and the
milestone plan. Don't build P1/P2 items unless asked.

## Hard rules (public repo, real bank data)

- NEVER commit, print, log or echo the Up token, `.env`, the SQLite database, or any real transaction data.
  Not in code, tests, fixtures, commit messages, PR text or screenshots. Tests use made-up data only.
- The token is only read server-side (Next.js route handlers / server code) and only sent to `api.up.com.au`.
- Bind to localhost only. No analytics, telemetry or third-party services.
- Never ask the user to paste the token into chat; they put it in `.env` themselves.
- Never move money. Only read, plus (P1, opt-in) categories/tags.
- Before every commit, check `git status` / the diff for secrets or personal data.

## Working rules

- Stack: Next.js 16 App Router + TypeScript, `better-sqlite3` (SQLite at `data/money.db`, git-ignored, chmod 600),
  Vitest (`npm test`, fixtures in `tests/fixtures.ts`, made-up data only). Recharts when charts arrive.
- Run: `npm run dev` or `npm run build && npm start` → http://127.0.0.1:4321 (localhost only). `npm run sync` syncs
  from the terminal and prints counts only.
- When inspecting real data from the shell, print counts/aggregates only, never descriptions, amounts or names.
  Even counts are personal: never write real-data numbers (transaction counts, dates, balances) into committed files.
- Money is integer cents (`valueInBaseUnits`), never floats.
- Spending excludes transfers between own accounts (`transferAccount` set), round-ups and interest; refunds
  reduce their category. Every on-screen total must equal the sum of the transactions behind it (tested).
- One milestone per session; each ends with something usable. Spike the full-history sync first (rate limits).
- Never commit or push unless asked; no Claude attribution in commits.

## Status

- [x] Milestone 0: PRD (write-spec format) and repo (29 Nov 2026)
- [~] Milestone 1: connect and sync (P0-1, P0-2) — built 29 Nov 2026, awaiting the user's look.
  `src/lib/up/client.ts` (UpClient: bearer token, refuses non-api.up.com.au URLs, 401 → invalid-token, 429/5xx →
  Retry-After or 1/2/4/8 s backoff, `paginate` follows links.next), `src/lib/db.ts` (schema, UTC ISO dates, raw JSON
  kept per row), `src/lib/sync.ts` (full newest-first, then incremental from last sync − 14 days; upsert by id; HELD
  rows in the window that Up no longer returns are deleted; sync_log records error kind only), `src/lib/runner.ts`
  (one background sync per process, sync-if-stale > 15 min), `/api/status` (?check=1 pings, ?auto=1 syncs if stale),
  `/api/sync` (POST), page = balances + latest 100 transactions + SyncPanel (polls while running).
  SPIKE RESULT: `x-ratelimit-remaining` starts at ~1000; a multi-year full history needs only tens of requests
  (about half a minute); incremental = a few requests, under a second. Not a constraint.
  DATA NOTES for Milestone 2: `transactionType` is present and useful (Purchase, Transfer, Round Up,
  Interest, Salary, Osko Payment Received, Payment, International Purchase, ATM Cash Out, Refund, …). Most Transfers
  and Round Ups have `transferAccount` (own accounts) but some Transfers don't (external). "Payment"/"Pay Anyone"
  (outgoing to people) and ATM cash outs are uncategorised by Up: decide how they count as spending.
- [ ] Milestone 2: overview and breakdowns (P0-3, P0-4, P0-5)
- [ ] Milestone 3: budgets (P0-6)
- [ ] Milestone 4: fix categories (P0-7), then two weeks of use
