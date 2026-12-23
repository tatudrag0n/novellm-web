import { and, eq } from "drizzle-orm";
import { parseChatMessages, trimChatMessages, type ChatMessage } from "@/lib/ai/chat-history";
import { getDb } from "@/lib/db";
import { workChatHistories } from "@/lib/db/schema";
import { getWork } from "@/lib/works/store";

/**
 * AIチャットの会話履歴を DB に保存する（ユーザー×作品で1件）。
 * 以前は localStorage のみで、開くたびに初期メッセージで上書きされて消えていた。
 * メッセージ列は JSON で保持する（対話シミュレーションのセッション保存と同じ方式）。
 */

async function assertWorkOwned(userId: string, workId: string): Promise<void> {
  const work = await getWork(userId, workId);
  if (!work) throw new Error("作品が見つかりません");
}

export async function getChatHistory(userId: string, workId: string): Promise<ChatMessage[]> {
  await assertWorkOwned(userId, workId);
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(workChatHistories)
      .where(and(eq(workChatHistories.userId, userId), eq(workChatHistories.workId, workId)))
      .limit(1)
  )[0];
  if (!row) return [];
  try {
    return parseChatMessages(JSON.parse(row.messages));
  } catch {
    return [];
  }
}

export async function saveChatHistoryToDb(
  userId: string,
  workId: string,
  messages: ChatMessage[],
): Promise<ChatMessage[]> {
  await assertWorkOwned(userId, workId);
  const trimmed = trimChatMessages(parseChatMessages(messages));
  const db = await getDb();
  await db
    .insert(workChatHistories)
    .values({ userId, workId, messages: JSON.stringify(trimmed) })
    .onConflictDoUpdate({
      target: [workChatHistories.userId, workChatHistories.workId],
      set: { messages: JSON.stringify(trimmed), updatedAt: new Date() },
    });
  return trimmed;
}

export async function deleteChatHistory(userId: string, workId: string): Promise<void> {
  await assertWorkOwned(userId, workId);
  const db = await getDb();
  await db
    .delete(workChatHistories)
    .where(and(eq(workChatHistories.userId, userId), eq(workChatHistories.workId, workId)));
}
