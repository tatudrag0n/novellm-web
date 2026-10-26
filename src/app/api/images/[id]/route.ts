import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getImageForUser } from "@/lib/images/store";
import { deleteWorkImage } from "@/lib/images/store";
import { readImage } from "@/lib/images/storage";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const row = await getImageForUser(auth.userId, id);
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
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    await deleteWorkImage(auth.userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
