import { NextResponse } from "next/server";
import { getPublicCoverImage } from "@/lib/images/store";
import { readImage } from "@/lib/images/storage";

/** 公開作品の表紙画像を未ログインでも表示するための配信。表紙以外・非公開作品は 404。 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const row = await getPublicCoverImage(id);
  if (!row) {
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }
  const bytes = await readImage(row.storageKey);
  if (!bytes) {
    return NextResponse.json({ error: "画像データがありません" }, { status: 404 });
  }
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": row.mimeType,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
