import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, register } from "@/lib/server/auth";
import { sendVerification } from "@/lib/server/emailauth";
import { customerLabel, link, notifyCustomer, notifyStaff } from "@/lib/server/notify";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) ?? {};
    const userId = await register(body);
    // the account exists either way; a code can be requested again from the wallet
    await sendVerification(userId).catch((err) => console.error("Verification email not sent:", err?.message));
    await notifyCustomer(userId, "welcome", () => ({
      subject: "Welcome to ESBet",
      lines: [
        "Thanks for joining ESBet. Your account is ready.",
        "We have sent you a separate email with a 6-digit code: enter it in your wallet to verify your email address. You need a verified email to withdraw, and to get updates on your deposits and withdrawals.",
        "Deposit by bank transfer, wire transfer or crypto from your wallet, then pick your matches: football, basketball, boxing and MMA.",
      ],
      action: link("Go to my wallet", "/wallet"),
    }));
    await notifyStaff("signup", async () => ({
      subject: "New customer",
      lines: [`${await customerLabel(userId)} just opened an account.`],
      action: link("Open customers", "/admin#users"),
    }));
    return Response.json({ account: await getAccount(userId) });
  });
