import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-helpers";
import { deleteAccount } from "@/lib/account/delete";
import { getCurrentUser } from "@/lib/auth";

const Schema = z.object({
  email: z.email().max(200),
  confirm: z.literal("DELETE"),
});

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "確認の入力が正しくありません" }, { status: 400 });
  }
  if (parsed.data.email.trim().toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "メールアドレスが一致しません" }, { status: 400 });
  }
  try {
    await deleteAccount(user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e, 502);
  }
}
