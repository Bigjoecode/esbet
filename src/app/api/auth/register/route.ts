import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, register } from "@/lib/server/auth";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) ?? {};
    const userId = await register(body);
    return Response.json({ account: await getAccount(userId) });
  });
