import Link from "next/link";
import { LIMITS, bonusPct, naira } from "@/lib/format";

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
          capped at {naira(LIMITS.maxPayout)}.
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

      <section aria-labelledby="welcome" className="mt-4 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">New here</p>
        <h2 id="welcome" className="mt-1 font-display text-3xl font-bold uppercase">
          {naira(LIMITS.startingBalance).replace(".00", "")} demo credits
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
    </div>
  );
}
