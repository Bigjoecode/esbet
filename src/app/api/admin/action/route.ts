import { adjustBalance, clearDemoBalances, createUser, deleteUser, detectTelegramChats, saveCasino, saveRacing, saveWhot, setBlocked, setUserPassword, updateUser, setEmail, setEventClosed, settleAll, testEmail, testTelegram, voidBet } from "@/lib/server/admin";
import { reviewDeposit, reviewWithdrawal, saveMethodSettings } from "@/lib/server/manual";
import { saveNotifySettings } from "@/lib/server/notify";
import { cancelMatch, saveMatch, settleFight, settleMatch } from "@/lib/server/matches";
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
      case "createUser":
        result = await createUser(adminId, body.user);
        break;
      case "updateUser":
        await updateUser(adminId, id, body.user);
        break;
      case "setPassword":
        await setUserPassword(adminId, id, body.password);
        break;
      case "deleteUser":
        await deleteUser(adminId, id);
        break;
      case "voidBet":
        await voidBet(adminId, id);
        break;
      case "closeEvent":
      case "reopenEvent":
        await setEventClosed(adminId, id, body.action === "closeEvent");
        break;
      case "approveDeposit":
      case "rejectDeposit":
        await reviewDeposit(adminId, id, body.action === "approveDeposit", body.amount);
        break;
      case "payWithdrawal":
      case "rejectWithdrawal":
        await reviewWithdrawal(adminId, id, body.action === "payWithdrawal", body.note);
        break;
      case "saveDepositMethods":
        await saveMethodSettings(adminId, body.methods);
        break;
      case "saveNotifications":
        await saveNotifySettings(adminId, body.settings);
        break;
      case "testEmail":
        await testEmail(adminId, body.to);
        break;
      case "detectTelegram":
        result = await detectTelegramChats(adminId);
        break;
      case "testTelegram":
        await testTelegram(adminId);
        break;
      case "saveCasino":
        result = await saveCasino(adminId, body.settings);
        break;
      case "saveWhot":
        result = await saveWhot(adminId, body.settings);
        break;
      case "saveRacing":
        result = await saveRacing(adminId, body.settings);
        break;
      case "clearDemo":
        result = await clearDemoBalances(adminId);
        break;
      case "saveMatch":
        result = await saveMatch(adminId, body.match);
        break;
      case "settleMatch":
        result = await settleMatch(adminId, id, { winners: body.winners, score: body.score });
        break;
      case "settleFight":
        result = await settleFight(adminId, id, body.winner);
        break;
      case "cancelMatch":
        result = await cancelMatch(adminId, id);
        break;
      case "settleAll":
        result = await settleAll(adminId);
        break;
      default:
        throw new ApiError(400, "Unknown action.");
    }
    return Response.json({ ok: true, result });
  });
