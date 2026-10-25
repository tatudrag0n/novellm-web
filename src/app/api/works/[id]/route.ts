import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { deleteWork, getWork } from "@/lib/works/store";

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
    return NextResponse.json({ work });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    await deleteWork(auth.userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
