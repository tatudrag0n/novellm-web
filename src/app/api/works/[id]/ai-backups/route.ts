import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { listAiBackups } from "@/lib/ai/action-backup";
import { getWork } from "@/lib/works/store";

/** AI チャットの自動/手動バックアップ一覧 (この作品分) */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const work = await getWork(auth.userId, id);
    if (!work) return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
    return NextResponse.json({ backups: await listAiBackups(auth.userId, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
