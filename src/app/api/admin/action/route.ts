import { adjustBalance, setBlocked, setEmail, setEventClosed, settleAll, voidBet } from "@/lib/server/admin";
import { ApiError, assertSameOrigin, handle, requireAdminId } from "@/lib/server/auth";

/** Back-office actions. Each one is recorded in the audit log. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const adminId = await requireAdminId();
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const id = String(body.id ?? "");
    let result: unknown = null;
    switch (body.action) {
      case "block":
      case "unblock":
        await setBlocked(adminId, id, body.action === "block");
        break;
      case "adjust":
        await adjustBalance(adminId, id, body.amount, body.note);
        break;
      case "setEmail":
        await setEmail(adminId, id, body.email);
        break;
      case "voidBet":
        await voidBet(adminId, id);
        break;
      case "closeEvent":
      case "reopenEvent":
        await setEventClosed(adminId, id, body.action === "closeEvent");
        break;
      case "settleAll":
        result = await settleAll(adminId);
        break;
      default:
        throw new ApiError(400, "Unknown action.");
    }
    return Response.json({ ok: true, result });
  });
