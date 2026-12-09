import { connection } from "next/server";
import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { depositOptions, requestDeposit, requestWithdrawal } from "@/lib/server/manual";

/** Bank transfer, wire transfer and crypto: the methods on offer and this customer's recent requests. */
export async function GET() {
  await connection();
  return handle(async () => {
    const userId = await requireUserId();
    return Response.json(await depositOptions(userId), { headers: { "Cache-Control": "no-store" } });
  });
}

/**
 * `kind: "withdrawal"`: the customer asks to be paid out to their bank or wallet.
 * Otherwise the customer has paid a deposit: record it for staff to check and credit.
 */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const id = body.kind === "withdrawal" ? await requestWithdrawal(userId, body) : await requestDeposit(userId, body);
    return Response.json({ id, ...(await depositOptions(userId)), account: await getAccount(userId) });
  });
