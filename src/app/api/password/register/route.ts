import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  EmailTakenError,
  PASSWORD_PROCESSING_ERROR_MESSAGE,
  PasswordValidationError,
  registerWithPassword,
} from "@/lib/password";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200),
  password: z.string().max(200),
  name: z.string().max(100).optional(),
  acceptedTerms: z.boolean().optional(),
  ageDeclared: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (!(await checkRateLimit(`password-register:${clientIp(request)}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力内容が不正です" }, { status: 400 });
  }
  // ログイン済みなら、そのメールアドレス宛ての「パスワード設定」として通す
  const session = await getCurrentUser();
  try {
    const result = await registerWithPassword({
      ...parsed.data,
      ...(session ? { session } : {}),
    });
    return NextResponse.json({ ok: true, mode: result.mode });
  } catch (e) {
    if (e instanceof EmailTakenError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: 409 });
    }
    if (e instanceof PasswordValidationError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    // 想定外(DB 障害やプラットフォームの制約など)。生の例外文字列は返さない
    console.error("[password] register failed", (e as Error).message);
    return NextResponse.json({ error: PASSWORD_PROCESSING_ERROR_MESSAGE }, { status: 500 });
  }
}
