# ESBet

A sportsbook web app: live and pre-match odds for football, basketball, boxing and UFC (MMA), a bet slip with
singles and accumulators, accumulator bonus, booking codes, user accounts, bet history with automatic
settlement, and a wallet.

**Fixtures, scores and odds are simulated by default.** Add an odds feed key to show real fixtures and prices
instead: see [Real odds](#real-odds).
See also [Going to production](#going-to-production).

**Demo credits are off by default.** New accounts start at $0 and fund their wallet by deposit. Set
`DEMO_CREDITS=true` to run with play money instead: a $100 starting balance, free top-ups in the wallet and demo
wording across the site. Accounts opened while demo credits were on can be emptied from the back office overview
(**Remove demo balances**). Sign-up takes a mobile number from any country, entered with its country code.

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
| Back office | `src/lib/server/admin.ts`, `/admin` | Figures, customers, bets, payments and an activity log for staff. See [Back office](#back-office). |
| Real odds feed | `src/lib/odds` | Used instead of the simulated engine when `ODDS_API_KEY` is set. See [Real odds](#real-odds). |
| API | `src/app/api` | `GET /api/events`, `GET /api/events/[id]`, `POST /api/selections` (current odds and results), `POST /api/bets` (validates a bet against current odds). |
| Email codes | `src/lib/server/emailauth.ts`, `email.ts` | Email verification and password reset by 6-digit code. See [Email](#email). |
| Accounts | `src/lib/server/auth.ts` | Nigerian mobile number + password. Passwords are hashed with scrypt; sessions are random tokens in an httpOnly cookie, stored hashed. Five wrong passwords lock the account for 15 minutes. |
| Virtual football | `src/lib/odds/virtual.ts`, `/virtuals` | A league of invented teams with a round every 3 minutes. See [Virtuals](#virtuals). |
| App and notifications | `src/app/manifest.ts`, `public/sw.js`, `src/lib/server/push.ts`, `settle.ts` | Installable app, bet-result push notifications and background settlement. See [App and notifications](#app-and-notifications). |
| Bonuses | `onDeposit` in `src/lib/server/account.ts`, `PROMO` in `src/lib/format.ts` | Welcome bonus and referrals, paid as free bets. See [Bonuses](#bonuses). |
| Cashout | `cashoutValue` in `src/lib/betting.ts` | An open bet can be settled early from My Bets. The offer is the payout it would win × the chance it still wins at current prices (house margin removed) × 0.95. Every undecided selection needs a live price, so with the real feed cashout stops at kick-off. |
| Wallet, bets, settlement | `src/lib/server/account.ts` | The server owns balances. Stakes, payouts and top-ups run in database transactions with the user row locked. Finished bets settle when the account is read. |
| Database | `src/lib/server/db.ts` | Schema and the Postgres/PGlite connection. Money is stored in cents (US dollars); the columns are still named `*_kobo` from when the site ran in naira. |
| Real odds feed | `src/lib/odds` | Used instead of the simulated engine when `ODDS_API_KEY` is set. See [Real odds](#real-odds). |
| API | `src/app/api` | Also `auth/register`, `auth/login`, `auth/logout`, `me`, `wallet/deposit`. |
| Payments | `src/lib/server/payments.ts`, `flutterwave.ts` | Flutterwave deposits (hosted checkout) and withdrawals (bank transfers). See [Payments](#payments). |
| Client state | `src/lib/store.ts` | Mirrors the account from `/api/me`. Only the bet slip is kept in `localStorage`. |
| UI | `src/components`, `src/app` | Design tokens are in `src/app/globals.css`. |

Team badges are generated shields in each club's colours (`src/lib/teams.ts`), not official crests, because
club logos are trademarks. Once you have licensed artwork, add the URLs to `TEAM_LOGOS` in that file and the
logos replace the badges everywhere. Flags are from flag-icons (MIT) in `public/flags`; icons are Tabler (MIT).

Betting rules live in `src/lib/format.ts` (`LIMITS`, `bonusPct`): stake $1 to $5,000, up to 40 selections,
one selection per match, payout capped at $500,000. All amounts are US dollars.

## Payments

**Currency.** The site runs in US dollars. Deposits are charged in USD, which needs USD collections enabled on
the Flutterwave account. Withdrawals still use the Nigerian bank flow (bank list, account lookup, transfer) with
the currency set to USD: that has not been run against Flutterwave and is unlikely to work as is, because USD
payouts need different beneficiary details. Rework withdrawals before going live.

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
- One withdrawal at a time per account, $10 to $5,000. Deposits $5 to $5,000.
- In live mode new accounts get no demo credits, demo top-ups are disabled, and any account that ever held demo
  credits cannot withdraw.

**Do not switch on live payments while the odds are simulated (no `ODDS_API_KEY`).** Customers would be staking real money on
matches that are not real. Live mode also needs the licence, KYC and a funded Flutterwave payout balance.
Flutterwave may require the server's IP addresses to be whitelisted for transfers, which Vercel's default
hosting cannot provide; check this in your dashboard before relying on withdrawals.

### Bank transfer, wire transfer and crypto

These three deposit methods are paid outside the site and credited by staff. They work without Flutterwave.

1. In the back office, open **Deposit methods**, enter the paying-in details for each method (bank account, wire
   details, wallet addresses) and switch on the ones you offer.
2. A customer picks a method in their wallet, pays, and submits the amount with their transfer reference or
   transaction hash. Nothing is credited yet.
3. Staff check that the money arrived, then approve the request under **Payments → To check**, entering the amount
   actually received. Approving credits the balance at once and triggers the welcome and referral bonuses.

A customer can have three requests waiting at a time. Crypto is not verified on-chain: staff must check the
transaction themselves before approving.

Withdrawals by bank transfer and crypto work the same way round. Switch them on in the same back-office tab
(**Payment methods**). The customer enters their bank or wallet details and the amount leaves their balance at
once. Staff send the money and click **Mark paid**, or **Reject** to return the amount. One withdrawal can be in
progress per customer. Requests from accounts that have held demo credits are flagged to staff.

## App and notifications

- **Installable.** The site has a web app manifest and icons, so phones and desktops can install it and
  open it full screen. Wallet → Account shows an **Install** button where the browser offers one (Chrome,
  Edge, Android). On iPhone: Share → Add to Home Screen.
- **Notifications.** Wallet → Account → "Bet result notifications" asks the browser's permission and
  registers the device. Customers are told when a bet wins, loses or is void. iPhone only supports this once
  the site is added to the Home Screen (iOS 16.4+). The signing keys are created on first use and kept in the
  database (`feed_sync`, key `push:vapid`); deleting them silently breaks every existing subscription.
- **Background settlement.** `settleDue` settles finished bets for all customers and sends the notifications.
  It runs after any visitor loads odds, at most once every 45 seconds, so on a site with traffic bets settle
  within about a minute without their owner visiting. `GET /api/cron/settle` runs the same job for a scheduler:
  `vercel.json` calls it once a day, which is the most Vercel's Hobby plan allows. For reliable notifications
  on a quiet site, call it every minute from Vercel Cron on a paid plan or from any external scheduler. Set
  `CRON_SECRET` to require a bearer token on that endpoint.
- The service worker caches nothing, so odds are always live; the app does not work offline.

## Bonuses

Rewards are paid into a separate **free bet balance**. It can be staked but never withdrawn.

- **Welcome bonus:** 100% of the first deposit as free bets, up to $100.
- **Referrals:** every customer has a code and share link in their wallet (`/?ref=CODE`). When someone signs up
  with it and makes a first deposit of $10 or more, the referrer gets a $10 free bet and the new
  customer $5. A customer is rewarded for at most 50 referrals.
- **One-cut insurance:** a cash accumulator of 5 or more selections that loses by exactly one, with every
  other selection winning, gets its stake back as a free bet, up to $50. Such a bet stays open after its
  first losing selection until the rest are decided.
- **Free bet rules:** tick "Use free bet" in the bet slip. Total odds must be 3.00 or more. A win pays the
  winnings to the cash balance, not the stake. No cashout. A void free bet goes back to the free bet balance.
- The amounts and rules are the `PROMO` constants in `src/lib/format.ts`.
- In demo mode (no Flutterwave key) a demo top-up counts as a deposit, so the offers can be tried. With real
  payments only Flutterwave deposits count.
- In the back office, profit counts cash stakes only: a free bet stake is not income, and its winnings are a cost.

Known weakness: one person can open several accounts to refer themselves. The deposit requirement limits
this, but real protection needs KYC (one verified identity per account).

## Virtuals

`/virtuals` is non-stop virtual football: 12 invented teams, 6 matches per round, a round every 3 minutes.
The next 5 rounds are open for betting. Betting closes at kick-off, the match plays out in about 70 seconds,
and bets settle when it ends. It works the same whether the sports odds are simulated or from the real feed.

- Results come from a secret that the server creates on first use and keeps in the database
  (`feed_sync`, key `virtual:secret`). Results cannot be worked out from the code, and prices are set from
  team strengths only, never from the result. Anyone who can read the database could predict results, so
  guard database access. Do not delete or change the secret: open virtual bets would settle on different results.
- Rounds are numbered from the clock and matches are not stored, so any past round can always be re-created
  to settle an old bet.
- Markets and the 6.5% margin are the same as simulated football. The timings and teams are in
  `src/lib/virtuals.ts`.
- Before taking real money on virtuals, a regulator will normally want the random number generator certified.

## Email

Sign-up asks for an email address. With a mail service configured, the site emails a 6-digit code to verify
it, and **Forgot password?** on the log-in form emails a reset code to the verified address.

Set `RESEND_API_KEY` to a key from [Resend](https://resend.com) and `EMAIL_FROM` to a sender on a domain you
have verified there, for example `ESBet <no-reply@yourdomain.com>`. Without `EMAIL_FROM` the sender is
Resend's test address, which only delivers to the email address of your own Resend account.

- Without `RESEND_API_KEY`, production sends nothing: emails are saved but not verified, and password reset
  says it is unavailable. In local development the emails are printed to the server console instead.
- Codes last 15 minutes and allow 5 guesses. A user can request one a minute, five an hour.
- Login stays phone + password. A reset can be requested with the phone number or the verified email. The
  answer is the same whether or not the account exists. A successful reset signs out every device.
- Withdrawals need a verified email once the mail service is on.
- Changing an email that is already verified needs the account password.
- Customers who signed up before this, or whose email is unverified, cannot reset their password themselves.
  They add and verify an email in Wallet → Account while logged in.

## Back office

Set `ADMIN_PHONES` to the phone numbers of your staff accounts, comma-separated (for example
`08031234567,08029876543`), and redeploy. Those accounts, once registered and logged in, get an **Admin** link
in the header that opens `/admin`. With `ADMIN_PHONES` unset nobody has access. The server checks every admin
request; other accounts get "not found".

| Section | What it shows and does |
| --- | --- |
| Overview | Profit today, over 7 days and all time (stakes minus payouts on settled bets), open bets and the most they could pay out, customer balances, deposits and withdrawals, and the matches carrying the most risk. **Close betting** on a match locks its odds for everyone; open bets on it still settle. **Settle finished bets** pays out customers who have not opened the site since their matches ended. |
| Customers | Search by name or phone. Open a customer to see their bets and transactions, **suspend** the account (signs them out, blocks login and betting), **adjust the balance** with a reason the customer sees, or **set the email** (marked verified) for a customer who is locked out, so they can use Forgot password. |
| Bets | Latest bets by status. **Void** cancels an open bet and returns the stake. Settled bets cannot be voided. |
| Payments | Flutterwave deposits and withdrawals with their status. |
| Activity log | Every admin action, who took it and when. |

Limits to know: there is one staff role (every admin can do everything), staff accounts use the same phone and
password login as customers with no second factor.

**Your own matches.** The **Matches** tab lets staff create a match in any sport, with any markets and odds:
ready-made markets (match result, winner, over/under, both teams to score) or markets of their own with up to
eight outcomes. Customers find these under **Specials** and in each sport's list. Betting closes at the start
time. The match then waits for staff to **set the result**: the winning outcome of each market, or void. That
settles every bet on it at once and cannot be changed. A match can be changed until it starts and cancelled
(all bets void) until it has a result. Nothing adds a margin to these odds: staff set every price.

**Signing in with a password.** Set `ADMIN_PASSWORD` (ten characters or more) and anyone who opens `/admin` is
asked for it: no customer account or phone number is needed. A sign-in lasts twelve hours on that browser, five
wrong tries lock password sign-in for fifteen minutes, and changing the password signs everyone out. Actions
taken this way appear in the activity log under "admin". Staff phone numbers in `ADMIN_PHONES` keep working
alongside it.

## Real odds

Set `ODDS_API_KEY` to a key from [The Odds API](https://the-odds-api.com) and the site shows real fixtures,
prices and results. Without the key it stays on the simulated engine. `GET /api/health` reports which one is
in use and how many feed credits are left.

How it works:

- Fixtures, prices and results are copied into the database (`feed_events`). Pages read the copy. A league is
  refreshed when someone views it and its copy is older than the refresh interval, so a quiet site spends nothing.
- Prices: each bookmaker's margin is removed, the fair probabilities are averaged across bookmakers, and the
  house margin (6.5%) is applied. Markets: 1X2, Double Chance and Draw No Bet (football), Winner,
  Over/Under or Total, and Handicap, on the line most bookmakers offer. Whole-number lines are skipped.
- **Pre-match only.** Every market closes at kick-off. The feed has no match clock and its prices arrive late,
  which makes in-play betting unsafe. Matches in play show the score.
- If the feed stops answering, prices older than three refresh intervals are closed rather than sold stale.
- Bets settle from the feed's final score. A match with no result four days after kick-off is refunded.
- Only leagues the feed publishes results for are offered, because a bet that cannot be settled cannot be sold:
  Premier League, Champions League, Süper Lig, Brasileirão, A-League, J1 League, Liga MX, MLS, Saudi Pro League,
  EuroLeague, NBA and NBL. The feed has no results for boxing, UFC, La Liga, Serie A, Bundesliga, Ligue 2 or
  Ligue 1. Leagues out of season are skipped at no cost.
- Simulated matches cannot be bet on while the feed is on. Open bets on them still settle.

| Variable | Default | Meaning |
| --- | --- | --- |
| `ODDS_API_KEY` | none | Turns the feed on. |
| `ODDS_LEAGUES` | all 14 | Comma-separated league ids from `src/lib/catalog.ts` (for example `eng-pl,usa-nba`) to limit spending. |
| `ODDS_REFRESH_MINUTES` | `15` | How old a league's prices may get before they are fetched again. |
| `ODDS_SCORES_MINUTES` | `10` | How often results are checked while a league has matches in play. |
| `ODDS_REGIONS` | `eu` | Which bookmakers to price from. Each extra region multiplies the cost. |

**Credits.** A price refresh costs 3 credits per league and a results check costs 2. One busy league at the
defaults uses up to about 8,600 credits a month on prices alone (3 × 96 a day). The free plan (500 credits a month) is
only enough to try it: use one league and `ODDS_REFRESH_MINUTES=720`. All 14 leagues at the defaults can need
over 100,000 credits a month, so check the plan prices before choosing an interval.

### Making the credits last the month

The feed reports the credits left after every call. The site divides what is left over the days until the
allowance resets (the 1st of the month, UTC; set `ODDS_RESET_DAY` if yours resets on another day) and stretches
its refresh intervals until a day's refreshes fit that day's share. With plenty of credits `ODDS_REFRESH_MINUTES`
and `ODDS_SCORES_MINUTES` apply unchanged. With few, prices and results update less often, results first.
`/api/health` shows the current pace. Fewer leagues in `ODDS_LEAGUES` means fresher prices for the ones kept.
Set `ODDS_BUDGET=off` to switch the rationing off.

## Going to production

Taking real stakes needs things this demo does not have:

1. **A licence.** In the United States sports betting is licensed state by state by each state's gaming
   regulator, and is not legal in every state. Other countries have their own regulators.
2. **A trading-grade odds feed.** The Odds API integration gives real pre-match prices and results. For
   in-play betting, more leagues (La Liga, Serie A, Ligue 1, boxing) and more markets, use a sportsbook data supplier
   (Sportradar, Betradar, LSports) behind the same functions in `src/lib/odds/index.ts`.
3. **Verified accounts.** Emails are verified and passwords can be reset by email, but phone numbers are
   not verified. Add KYC and real age verification.
4. **Payments compliance.** Flutterwave is integrated; before going live add KYC checks before withdrawal,
   a rule that deposits must be staked before they can be withdrawn, and daily limits.
5. **Risk and compliance.** Stake limits per customer, bet delay on live markets, self-exclusion and deposit
   limits. The back office needs staff roles and two-factor login.
