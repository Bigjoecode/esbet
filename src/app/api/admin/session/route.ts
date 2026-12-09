import { connection } from "next/server";
import { adminLogin, adminLogout, adminPasswordSet, assertSameOrigin, handle, isPasswordAdmin } from "@/lib/server/auth";

/** Whether this browser is signed in to the back office with the admin password. */
export async function GET() {
  await connection();
  return handle(async () =>
    Response.json({ admin: await isPasswordAdmin(), passwordLogin: adminPasswordSet() }, { headers: { "Cache-Control": "no-store" } }),
  );
}

/** Sign in to the back office with the admin password. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = ((await request.json().catch(() => ({}))) ?? {}) as { password?: unknown };
    await adminLogin(body.password);
    return Response.json({ admin: true });
  });

export const DELETE = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    await adminLogout();
    return Response.json({ admin: false });
  });
