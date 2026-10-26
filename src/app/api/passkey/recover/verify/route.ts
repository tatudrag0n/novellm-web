import { NextResponse } from "next/server";
import { z } from "zod";
import { createRecoveryToken, consumeRecoveryCode } from "@/lib/passkey/recovery";
import { findUserByEmail } from "@/lib/passkey/server";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200),
  code: z.string().min(1).max(40),
});

const GENERIC_ERROR = "メールアドレスまたは復旧コードが正しくありません";

export async function POST(request: Request) {
  if (!(await checkRateLimit(`recover:${clientIp(request)}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
  }
  const user = await findUserByEmail(parsed.data.email);
  if (!user) {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
  }
  const ok = await consumeRecoveryCode(user.id, parsed.data.code);
  if (!ok) {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
  }
  const recoveryToken = await createRecoveryToken(user.id);
  return NextResponse.json({ recoveryToken });
}
