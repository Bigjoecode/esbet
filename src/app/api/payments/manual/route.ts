import { connection } from "next/server";
import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { depositOptions, requestDeposit } from "@/lib/server/manual";

/** Bank transfer, wire transfer and crypto: the methods on offer and this customer's recent requests. */
export async function GET() {
  await connection();
  return handle(async () => {
    const userId = await requireUserId();
    return Response.json(await depositOptions(userId), { headers: { "Cache-Control": "no-store" } });
  });
}

/** The customer has paid: record the request for staff to check and credit. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const id = await requestDeposit(userId, body);
    return Response.json({ id, ...(await depositOptions(userId)), account: await getAccount(userId) });
  });
