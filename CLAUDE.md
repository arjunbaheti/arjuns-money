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

- Stack (planned): Next.js App Router + TypeScript, `better-sqlite3`, Recharts. No other data services.
- Money is integer cents (`valueInBaseUnits`), never floats.
- Spending excludes transfers between own accounts (`transferAccount` set), round-ups and interest; refunds
  reduce their category. Every on-screen total must equal the sum of the transactions behind it (tested).
- One milestone per session; each ends with something usable. Spike the full-history sync first (rate limits).
- Never commit or push unless asked; no Claude attribution in commits.

## Status

- [x] Milestone 0: PRD (write-spec format) and repo (29 Nov 2026)
- [ ] Milestone 1: connect and sync (P0-1, P0-2)
- [ ] Milestone 2: overview and breakdowns (P0-3, P0-4, P0-5)
- [ ] Milestone 3: budgets (P0-6)
- [ ] Milestone 4: fix categories (P0-7), then two weeks of use
