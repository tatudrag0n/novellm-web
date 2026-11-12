import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { errorResponse } from "@/lib/api-helpers";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/password";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200),
  name: z.string().max(100).optional(),
  password: z.string().min(8).max(200),
  acceptedTerms: z.literal(true),
});

export async function POST(request: Request) {
  if (!(await checkRateLimit(`password-register:${clientIp(request)}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "入力内容が不正です。メールアドレスと 8 文字以上のパスワードを確認してください。" },
      { status: 400 },
    );
  }
  const email = parsed.data.email.trim().toLowerCase();
  try {
    const db = await getDb();
    const existing = (
      await db.select().from(users).where(eq(users.email, email)).limit(1)
    )[0];
    if (existing) {
      if (existing.passwordHash !== null) {
        return NextResponse.json(
          { error: "このメールアドレスは既に登録されています。ログインしてください。" },
          { status: 400 },
        );
      }
      const passwordHash = await hashPassword(parsed.data.password);
      await db
        .update(users)
        .set({
          name: parsed.data.name?.trim() || existing.name,
          passwordHash,
          termsAcceptedAt: existing.termsAcceptedAt ?? new Date(),
        })
        .where(eq(users.id, existing.id));
      return NextResponse.json({ ok: true });
    }
    const passwordHash = await hashPassword(parsed.data.password);
    await db.insert(users).values({
      id: crypto.randomUUID(),
      email,
      name: parsed.data.name?.trim() || email.split("@")[0],
      passwordHash,
      termsAcceptedAt: new Date(),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
