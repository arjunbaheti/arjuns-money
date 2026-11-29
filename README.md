# Arjun's Money

A personal finance dashboard for [Up Bank](https://up.com.au) that runs locally on your Mac. It syncs your accounts and transactions through Up's official API, then shows where your money goes and whether you're on track with your budgets.

- **Local only.** Runs on `localhost`; your Up token and transactions never leave your machine.
- **No upkeep.** Syncs straight from Up. No CSV exports, no manual entry.

See [PRD.md](PRD.md) for the full plan.

## Status

Milestone 1 (connect and sync) is built: it syncs your full Up history into a local database and lists your latest transactions. Spending breakdowns and budgets come next.

## Setup

Needs Node 20+.

1. Get a personal access token: in the Up app, or at <https://api.up.com.au>.
2. Copy `.env.example` to `.env` and paste the token after `UP_API_TOKEN=`. `.env` is git-ignored: never commit it.
3. `npm install`
4. `npm run build && npm start`, then open <http://127.0.0.1:4321>. The first sync pulls your full history (about half a minute).

Other commands: `npm run dev` (development server), `npm run sync` (sync from the terminal), `npm test`.

Your data lives in `data/money.db` on your machine only (git-ignored).
