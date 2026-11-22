import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { restoreAiBackup } from "@/lib/ai/action-backup";

/**
 * バックアップから復元する。
 * 復元前の状態も自動でバックアップされるので、この復元自体も取り消せる。
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; backupId: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { backupId } = await params;
  try {
    const result = await restoreAiBackup(auth.userId, backupId);
    if (result.imported === 0) {
      return NextResponse.json(
        { error: result.failed[0] ?? "復元できませんでした" },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return errorResponse(e);
  }
}
