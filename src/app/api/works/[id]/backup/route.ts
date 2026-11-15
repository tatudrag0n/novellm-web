import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { backupFileName, exportWorkBackup } from "@/lib/works/backup";

/** 作品 1 件を JSON ファイルとして書き出す */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const backup = await exportWorkBackup(id, auth.userId);
    // ファイル名は日本語を避けて ASCII に保つ(作品 ID の先頭 8 文字)
    const label = id.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 8) || "work";
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backupFileName(new Date(), label)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if ((e as Error).message === "作品が見つかりません") {
      return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
    }
    return errorResponse(e, 500);
  }
}
