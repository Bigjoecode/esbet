import { connection } from "next/server";
import { handle, requireUserId } from "@/lib/server/auth";
import { listBanks } from "@/lib/server/flutterwave";

export async function GET() {
  await connection();
  return handle(async () => {
    await requireUserId();
    return Response.json({ banks: await listBanks() });
  });
}
