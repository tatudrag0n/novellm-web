import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { dialogueSessions } from "@/lib/db/schema";
import { getWork } from "@/lib/works/store";

/**
 * 人物同士の対話シミュレーションのセッション保存。
 * セリフ列は JSON で保持する（1 セッション数百行程度の前提）。
 */

export interface DialogueLine {
  /** 発言した人物の ID。地の文・ト書きは null */
  speakerId: string | null;
  /** 表示名（生成時点の名前を固定する） */
  name: string;
  text: string;
}

export interface DialogueSession {
  id: string;
  workId: string;
  title: string;
  characterIds: string[];
  situation: string;
  lines: DialogueLine[];
  createdAt: string;
  updatedAt: string;
}

function parseJsonArray<T>(value: string | null | undefined, fallback: T[]): T[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function toSession(row: typeof dialogueSessions.$inferSelect): DialogueSession {
  return {
    id: row.id,
    workId: row.workId,
    title: row.title,
    characterIds: parseJsonArray<string>(row.characterIds, []),
    situation: row.situation,
    lines: parseJsonArray<DialogueLine>(row.lines, []),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertWorkOwned(userId: string, workId: string): Promise<void> {
  const work = await getWork(userId, workId);
  if (!work) throw new Error("作品が見つかりません");
}

export async function createDialogueSession(
  userId: string,
  input: {
    workId: string;
    title: string;
    characterIds: string[];
    situation: string;
    lines: DialogueLine[];
  },
): Promise<DialogueSession> {
  await assertWorkOwned(userId, input.workId);
  const db = await getDb();
  const row = {
    id: crypto.randomUUID(),
    userId,
    workId: input.workId,
    title: input.title.slice(0, 120),
    characterIds: JSON.stringify(input.characterIds),
    situation: input.situation,
    lines: JSON.stringify(input.lines),
  };
  const [created] = await db.insert(dialogueSessions).values(row).returning();
  return toSession(created);
}

export async function listDialogueSessions(
  userId: string,
  workId: string,
): Promise<DialogueSession[]> {
  await assertWorkOwned(userId, workId);
  const db = await getDb();
  const rows = await db
    .select()
    .from(dialogueSessions)
    .where(and(eq(dialogueSessions.userId, userId), eq(dialogueSessions.workId, workId)))
    .orderBy(desc(dialogueSessions.updatedAt))
    .limit(50);
  return rows.map(toSession);
}

export async function getDialogueSession(
  userId: string,
  sessionId: string,
): Promise<DialogueSession | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(dialogueSessions)
      .where(and(eq(dialogueSessions.id, sessionId), eq(dialogueSessions.userId, userId)))
      .limit(1)
  )[0];
  return row ? toSession(row) : null;
}

export async function appendDialogueLines(
  userId: string,
  sessionId: string,
  newLines: DialogueLine[],
): Promise<DialogueSession> {
  const session = await getDialogueSession(userId, sessionId);
  if (!session) throw new Error("セッションが見つかりません");
  const lines = [...session.lines, ...newLines].slice(-600);
  const db = await getDb();
  const [updated] = await db
    .update(dialogueSessions)
    .set({ lines: JSON.stringify(lines), updatedAt: new Date() })
    .where(eq(dialogueSessions.id, sessionId))
    .returning();
  return toSession(updated);
}

export async function deleteDialogueSession(userId: string, sessionId: string): Promise<void> {
  const session = await getDialogueSession(userId, sessionId);
  if (!session) throw new Error("セッションが見つかりません");
  const db = await getDb();
  await db.delete(dialogueSessions).where(eq(dialogueSessions.id, sessionId));
}

/** セッションの全セリフを、資料保存・コピー用のプレーンテキストにする */
export function dialogueToText(session: DialogueSession): string {
  return session.lines
    .map((line) => (line.speakerId ? `${line.name}：${line.text}` : line.text))
    .join("\n");
}
