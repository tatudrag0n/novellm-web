import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { dialogueToText, getDialogueSession } from "@/lib/dialogue/store";
import { createSettingDocument } from "@/lib/settings/store";

/** 対話セッションを作品の設定資料として保存する */
export async function POST(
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
    const body = [
      "※ 対話シミュレーション（非正史の素材）で生成した会話です。",
      `状況: ${session.situation}`,
      "",
      dialogueToText(session),
    ].join("\n");
    const document = await createSettingDocument(auth.userId, id, {
      title: `対話シム: ${session.title}`.slice(0, 120),
      body,
      sourceName: "対話シミュレーション",
    });
    return NextResponse.json({ documentId: document.id });
  } catch (e) {
    return errorResponse(e, 400);
  }
}
