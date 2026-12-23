import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { MAX_STORED_CHAT_MESSAGES, type ChatMessage } from "@/lib/ai/chat-history";
import { deleteChatHistory, getChatHistory, saveChatHistoryToDb } from "@/lib/chat/history-store";

/**
 * AIチャットの会話履歴（ユーザー×作品）。
 * 本人の作品についてのみ読み書きできる。履歴の実体は DB に保存し、
 * 再読み込み・端末変更でも残る。
 */

const MessageSchema = z.looseObject({
  id: z.string().min(1).max(100),
  role: z.enum(["user", "assistant"]),
  text: z.string().max(200_000),
});

const PutSchema = z.object({
  messages: z.array(MessageSchema).max(MAX_STORED_CHAT_MESSAGES),
});

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const messages = await getChatHistory(auth.userId, id);
    return NextResponse.json({ messages });
  } catch (e) {
    return errorResponse(e, 404);
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = PutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  try {
    const messages = await saveChatHistoryToDb(
      auth.userId,
      id,
      parsed.data.messages as ChatMessage[],
    );
    return NextResponse.json({ messages });
  } catch (e) {
    return errorResponse(e, 404);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    await deleteChatHistory(auth.userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e, 404);
  }
}
