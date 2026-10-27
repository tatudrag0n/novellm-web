import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export type AiMode = "operator" | "byok";

/** 既定は運営 AI。BYOK は上級者向けの任意設定 */
export async function getAiMode(userId: string): Promise<AiMode> {
  const db = await getDb();
  const row = (
    await db.select({ aiMode: users.aiMode }).from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  return row?.aiMode === "byok" ? "byok" : "operator";
}

export async function setAiMode(userId: string, mode: AiMode): Promise<void> {
  const db = await getDb();
  await db.update(users).set({ aiMode: mode }).where(eq(users.id, userId));
}
