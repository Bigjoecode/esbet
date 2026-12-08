import { connection } from "next/server";
import { getAccount } from "@/lib/server/account";
import { currentUserId, handle } from "@/lib/server/auth";

/** The signed-in user's account, or { account: null } for guests. Settles finished bets. */
export async function GET() {
  // per-request data: never prerender this route at build time
  await connection();
  return handle(async () => {
    const userId = await currentUserId();
    const account = userId ? await getAccount(userId) : null;
    return Response.json({ account }, { headers: { "Cache-Control": "no-store" } });
  });
}
