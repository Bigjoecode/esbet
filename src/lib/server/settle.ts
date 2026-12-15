import "server-only";

/**
 * Background settlement: settle finished bets for every customer and tell them
 * the result by push notification. Runs at most once every 45 seconds across all
 * servers, however often it is called.
 */
import { settleOpenBets } from "./account";
import { query } from "./db";
import { notify } from "./push";
import { settleRaceBets } from "./racing";

const EVERY_MS = 45_000;
let lastTry = 0;

const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export async function settleDue(): Promise<{ accounts: number; settled: number } | null> {
  const now = Date.now();
  // cheap check first, so most calls do not touch the database
  if (now - lastTry < EVERY_MS / 3) return null;
  lastTry = now;
  try {
    const claimed = await query(
      `INSERT INTO feed_sync (key, locked_at) VALUES ('settle', $1)
       ON CONFLICT (key) DO UPDATE SET locked_at = $1 WHERE feed_sync.locked_at < $2
       RETURNING key`,
      [now, now - EVERY_MS],
    );
    if (claimed.rows.length === 0) return null;

    // settle finished virtual races for everyone (pays out players who have left the page)
    await settleRaceBets().catch((err) => console.error("Race settlement failed", err));

    const users = await query("SELECT DISTINCT user_id FROM bets WHERE status = 'open' LIMIT 200");
    let settled = 0;
    for (const row of users.rows) {
      for (const bet of await settleOpenBets(row.user_id)) {
        settled++;
        const name = bet.freebet ? "free bet" : "bet";
        await notify(row.user_id, {
          title: bet.status === "won" ? `Your ${name} won ${money(bet.paid)}` : bet.status === "void" ? `Your ${name} was void` : `Your ${name} lost`,
          body:
            bet.status === "won"
              ? `Bet ${bet.id}: ${money(bet.paid)} is in your wallet.`
              : bet.status === "void"
                ? `Bet ${bet.id}: your stake was returned.`
                : bet.insurance > 0
                  ? `Bet ${bet.id} lost by one selection. ${money(bet.insurance)} is back as a free bet.`
                  : `Bet ${bet.id} did not win this time.`,
          url: "/bets",
          tag: bet.id,
        });
      }
    }
    return { accounts: users.rows.length, settled };
  } catch (err) {
    console.error("Background settlement failed", err);
    return null;
  }
}
