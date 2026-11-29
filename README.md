# Arjun's Money

A personal finance dashboard for [Up Bank](https://up.com.au) that runs locally on your Mac. It syncs your accounts and transactions through Up's official API, then shows where your money goes and whether you're on track with your budgets.

- **Local only.** Runs on `localhost`; your Up token and transactions never leave your machine.
- **No upkeep.** Syncs straight from Up. No CSV exports, no manual entry.

See [PRD.md](PRD.md) for the full plan.

## Status

Planning. Nothing to run yet; Milestone 1 (connect and sync) is next.

## Setup (once Milestone 1 lands)

1. Get a personal access token: in the Up app, or at <https://api.up.com.au>.
2. Copy `.env.example` to `.env` and paste the token after `UP_API_TOKEN=`.
3. `.env` is git-ignored. Never commit it, and never paste the token anywhere else.
