import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { deleteProvider } from "@/lib/byok/store";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
    }
    const deleted = await deleteProvider(userId, id);
    if (!deleted) {
      return NextResponse.json({ error: "プロバイダーが見つかりません" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: `削除に失敗しました: ${(e as Error).message}` },
      { status: 500 },
    );
  }
}
