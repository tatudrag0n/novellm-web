import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { deleteDialogueSession, getDialogueSession } from "@/lib/dialogue/store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id, sessionId } = await params;
  const session = await getDialogueSession(auth.userId, sessionId);
  if (!session || session.workId !== id) {
    return NextResponse.json({ error: "セッションが見つかりません" }, { status: 404 });
  }
  return NextResponse.json({ session });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id, sessionId } = await params;
  try {
    const session = await getDialogueSession(auth.userId, sessionId);
    if (!session || session.workId !== id) {
      return NextResponse.json({ error: "セッションが見つかりません" }, { status: 404 });
    }
    await deleteDialogueSession(auth.userId, sessionId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e, 404);
  }
}
