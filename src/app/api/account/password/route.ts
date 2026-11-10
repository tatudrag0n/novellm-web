import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { errorResponse } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/password";

const Schema = z.object({
  password: z.string().min(8).max(200),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "パスワードは 8 文字以上 200 文字以内で入力してください" },
      { status: 400 },
    );
  }
  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const db = await getDb();
    await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
