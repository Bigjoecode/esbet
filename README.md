# ESBet

A sportsbook web app: live and pre-match odds for football, basketball and ice hockey, a bet slip with
singles and accumulators, accumulator bonus, booking codes, user accounts, bet history with automatic
settlement, and a wallet.

**It runs in demo mode.** Fixtures, scores and odds are simulated, and balances are play money. No real money
moves. See [Going to production](#going-to-production).

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```

Locally the app needs no database server: without `DATABASE_URL` it uses PGlite, an embedded Postgres stored
in `.data/`. In production set `DATABASE_URL` (or `POSTGRES_URL`) to any Postgres database. Tables are created
automatically on first use.

Built with Next.js 16 (App Router, Cache Components), React 19, TypeScript and Tailwind CSS 4.

## How it works

| Part | Where | Notes |
| --- | --- | --- |
| Sports, leagues, teams | `src/lib/catalog.ts` | Add a league here and it appears everywhere. |
| Odds engine | `src/lib/engine.ts` | Generates fixtures per league per day, simulates each match, prices markets from the score and time left (6.5% margin), and settles selections. Everything is a pure function of the event id and the current time, so the server keeps no state. |
| API | `src/app/api` | `GET /api/events`, `GET /api/events/[id]`, `POST /api/selections` (current odds and results), `POST /api/bets` (validates a bet against current odds). |
| Accounts | `src/lib/server/auth.ts` | Nigerian mobile number + password. Passwords are hashed with scrypt; sessions are random tokens in an httpOnly cookie, stored hashed. Five wrong passwords lock the account for 15 minutes. |
| Wallet, bets, settlement | `src/lib/server/account.ts` | The server owns balances. Stakes, payouts and top-ups run in database transactions with the user row locked. Finished bets settle when the account is read. |
| Database | `src/lib/server/db.ts` | Schema and the Postgres/PGlite connection. Money is stored as whole kobo. |
| API | `src/app/api` | Also `auth/register`, `auth/login`, `auth/logout`, `me`, `wallet/deposit`. |
| Payments | `src/lib/server/payments.ts`, `flutterwave.ts` | Flutterwave deposits (hosted checkout) and withdrawals (bank transfers). See [Payments](#payments). |
| Client state | `src/lib/store.ts` | Mirrors the account from `/api/me`. Only the bet slip is kept in `localStorage`. |
| UI | `src/components`, `src/app` | Design tokens are in `src/app/globals.css`. |

Team badges are generated shields in each club's colours (`src/lib/teams.ts`), not official crests, because
club logos are trademarks. Once you have licensed artwork, add the URLs to `TEAM_LOGOS` in that file and the
logos replace the badges everywhere. Flags are from flag-icons (MIT) in `public/flags`; icons are Tabler (MIT).

Betting rules live in `src/lib/format.ts` (`LIMITS`, `bonusPct`): stake ₦100 to ₦500,000, up to 40 selections,
one selection per match, payout capped at ₦50,000,000.

## Payments

Deposits and withdrawals go through Flutterwave. They are off until you add keys, and the wallet then shows
Deposit and Withdraw forms.

| Variable | Value |
| --- | --- |
| `FLW_SECRET_KEY` | Your Flutterwave secret key. A test key (`FLWSECK_TEST-…`) runs everything in Flutterwave's sandbox. |
| `FLW_WEBHOOK_HASH` | Any long random string. Enter the same value as the "secret hash" in the Flutterwave dashboard. |
| `ALLOW_LIVE_PAYMENTS` | Must be `true` before a live key is accepted. Without it a live key is ignored. |

In the Flutterwave dashboard set the webhook URL to `https://<your-domain>/api/webhooks/flutterwave`.

How money is kept safe:

- A deposit is credited only after the server asks Flutterwave to verify the transaction and the amount and
  currency match. The redirect and the webhook both lead to the same check, and a payment is credited once.
- A withdrawal takes the money from the balance first, then sends the transfer. A failed transfer returns the
  money; a transfer with no answer stays reserved until Flutterwave reports the result.
- One withdrawal at a time per account, ₦1,000 to ₦500,000. Deposits ₦100 to ₦500,000.
- In live mode new accounts get no demo credits, demo top-ups are disabled, and any account that ever held demo
  credits cannot withdraw.

**Do not switch on live payments while the odds engine is simulated.** Customers would be staking real money on
matches that are not real. Live mode also needs the licence, KYC and a funded Flutterwave payout balance.
Flutterwave may require the server's IP addresses to be whitelisted for transfers, which Vercel's default
hosting cannot provide; check this in your dashboard before relying on withdrawals.

## Going to production

Taking real stakes needs things this demo does not have:

1. **A licence.** In Nigeria that means the National Lottery Regulatory Commission and/or the state regulator
   you operate in (for example the Lagos State Lotteries and Gaming Authority).
2. **A real odds and results feed.** Replace `src/lib/engine.ts` with a provider that exposes the same
   `listEvents`, `getEvent` and `selectionState` functions.
3. **Verified accounts.** Accounts and the server-side ledger exist, but phone numbers are not verified.
   Add SMS one-time codes, password reset, KYC and real age verification.
4. **Payments compliance.** Flutterwave is integrated; before going live add KYC checks before withdrawal,
   a rule that deposits must be staked before they can be withdrawn, and daily limits.
5. **Risk and compliance.** Stake limits per customer, bet delay on live markets, self-exclusion and deposit
   limits, audit logs.
