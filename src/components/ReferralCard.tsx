"use client";

import { useState } from "react";
import { PROMO, naira } from "@/lib/format";
import { useStore } from "@/lib/store";
import Icon from "./Icon";

const money = (n: number) => naira(n).replace(".00", "");

/** The customer's referral code, with copy and WhatsApp share, and how many friends have joined. */
export default function ReferralCard() {
  const code = useStore((s) => s.refCode);
  const referrals = useStore((s) => s.referrals);
  const [copied, setCopied] = useState(false);
  if (!code) return null;

  const link = () => `${window.location.origin}/?ref=${code}`;
  const message = () =>
    `Join me on ESBet. Sign up with my code ${code} and get a ${money(PROMO.refereeReward)} free bet on your first deposit: ${link()}`;

  return (
    <section aria-labelledby="refer" className="mt-6 rounded-xl border border-line bg-surface p-4">
      <h2 id="refer" className="text-sm font-semibold">
        Refer a friend, get a {money(PROMO.referrerReward)} free bet
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Share your code. When a friend signs up with it and makes a first deposit of {money(PROMO.referralMinDeposit)} or
        more, you get a {money(PROMO.referrerReward)} free bet and they get {money(PROMO.refereeReward)}.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="flex h-11 items-center rounded-md bg-bg px-4 font-mono text-base font-bold tracking-widest">{code}</span>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard?.writeText(link()).catch(() => {});
            setCopied(true);
          }}
          className="flex h-11 items-center gap-1.5 rounded-md border border-line px-4 text-sm font-semibold hover:border-muted"
        >
          <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Link copied" : "Copy link"}
        </button>
        <button
          type="button"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, "_blank", "noopener")}
          className="h-11 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim"
        >
          Share on WhatsApp
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        {referrals.joined === 0
          ? "No friends have joined with your code yet."
          : `${referrals.joined} joined with your code · ${referrals.rewarded} earned you a reward.`}
      </p>
    </section>
  );
}
