import Link from "next/link";
import { LIMITS, PROMO, bonusPct, money } from "@/lib/format";

export const metadata = { title: "Promotions" };

const ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export default function PromotionsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">Promotions</h1>

      <section aria-labelledby="acca" className="rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">Every multiple bet</p>
        <h2 id="acca" className="mt-1 font-display text-3xl font-bold uppercase">
          Accumulator bonus
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Put 4 or more selections on one slip and your winnings are boosted automatically. Only selections
          priced at 1.20 or higher count. The bonus applies to winnings, not your stake, and a total payout is
          capped at {money(LIMITS.maxPayout)}.
        </p>
        <table className="mt-4 w-full text-sm">
          <caption className="sr-only">Bonus by number of qualifying selections</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="py-2 font-semibold">Selections</th>
              <th scope="col" className="py-2 text-right font-semibold">Bonus on winnings</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {ROWS.map((n) => (
              <tr key={n} className="border-b border-line/60 last:border-0">
                <td className="py-2">{n === 15 ? "15 or more" : n}</td>
                <td className="py-2 text-right font-bold text-volt">+{bonusPct(n)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="first-deposit" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">Welcome bonus</p>
        <h2 id="first-deposit" className="mt-1 font-display text-3xl font-bold uppercase">
          {PROMO.welcomePct}% of your first deposit, up to {money(PROMO.welcomeMax).replace(".00", "")}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Your first deposit is matched with free bets, added to your account the moment the deposit lands. Deposit{" "}
          {money(50).replace(".00", "")} and get {money(50).replace(".00", "")} in free bets.
        </p>
      </section>

      <section aria-labelledby="referral" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">Refer a friend</p>
        <h2 id="referral" className="mt-1 font-display text-3xl font-bold uppercase">
          {money(PROMO.referrerReward).replace(".00", "")} for you, {money(PROMO.refereeReward).replace(".00", "")} for them
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Share the referral code in your wallet. When a friend signs up with it and makes a first deposit of{" "}
          {money(PROMO.referralMinDeposit).replace(".00", "")} or more, you both get free bets. You can be rewarded for up
          to {PROMO.referralCap} friends.
        </p>
        <Link
          href="/wallet"
          className="mt-4 inline-flex h-11 items-center rounded-md bg-volt px-5 text-sm font-bold text-bg hover:bg-volt-dim"
        >
          Get my code
        </Link>
      </section>

      <section aria-labelledby="one-cut" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">One-cut insurance</p>
        <h2 id="one-cut" className="mt-1 font-display text-3xl font-bold uppercase">
          One selection lets you down? Stake back
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Place an accumulator of {PROMO.insuranceMinSelections} or more selections. If exactly one selection loses and all
          the others win, your stake comes back as a free bet, up to {money(PROMO.insuranceMax).replace(".00", "")}. It
          applies automatically to bets staked from your balance, not to free bets.
        </p>
      </section>

      <section aria-labelledby="freebets" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <h2 id="freebets" className="font-display text-2xl font-bold uppercase">How free bets work</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted">
          <li>Tick &ldquo;Use free bet&rdquo; in the bet slip to stake from your free bet balance.</li>
          <li>The bet needs total odds of {PROMO.freebetMinOdds.toFixed(2)} or more.</li>
          <li>If it wins, the winnings are paid to your balance. The free bet stake itself is not returned.</li>
          <li>Free bets cannot be withdrawn or cashed out. A void free bet is returned to your free bet balance.</li>
        </ul>
      </section>

      {process.env.DEMO_CREDITS === "true" && (
      <section aria-labelledby="welcome" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">New here</p>
        <h2 id="welcome" className="mt-1 font-display text-3xl font-bold uppercase">
          {money(LIMITS.startingBalance).replace(".00", "")} demo credits
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Every new visitor starts with demo credits to try the sportsbook. You can add more at any time from
          your wallet. Demo credits are play money and have no cash value.
        </p>
        <Link
          href="/wallet"
          className="mt-4 inline-flex h-11 items-center rounded-md bg-volt px-5 text-sm font-bold text-bg hover:bg-volt-dim"
        >
          Open wallet
        </Link>
      </section>
      )}
    </div>
  );
}
