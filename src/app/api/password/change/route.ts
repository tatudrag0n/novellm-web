import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import {
  PASSWORD_PROCESSING_ERROR_MESSAGE,
  PasswordValidationError,
  changePassword,
} from "@/lib/password";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().max(200),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  if (!(await checkRateLimit(`password-change:${userId}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力内容が不正です" }, { status: 400 });
  }
  try {
    await changePassword(userId, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof PasswordValidationError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    // 想定外(DB 障害やプラットフォームの制約など)。生の例外文字列は返さない
    console.error("[password] change failed", (e as Error).message);
    return NextResponse.json({ error: PASSWORD_PROCESSING_ERROR_MESSAGE }, { status: 500 });
  }
}
