import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, login } from "@/lib/server/auth";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) ?? {};
    const userId = await login(body);
    return Response.json({ account: await getAccount(userId) });
  });
