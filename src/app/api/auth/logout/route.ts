import { assertSameOrigin, handle, logout } from "@/lib/server/auth";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    await logout();
    return Response.json({ ok: true });
  });
