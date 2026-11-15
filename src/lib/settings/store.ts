import { and, desc, eq, ne } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { settingDocuments, works } from "@/lib/db/schema";
import type { SettingDocumentInput, SettingDocumentRow } from "./types";

export type { SettingDocumentInput, SettingDocumentRow } from "./types";

export const MAX_SETTING_BODY = 200_000;

function toRow(row: typeof settingDocuments.$inferSelect): SettingDocumentRow {
  return {
    id: row.id,
    workId: row.workId,
    title: row.title,
    body: row.body,
    sourceName: row.sourceName,
    distributedAt: row.distributedAt ? row.distributedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertWorkOwned(db: AppDb, userId: string, workId: string): Promise<void> {
  const row = (
    await db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.id, workId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("作品が見つかりません");
}

async function assertDocumentOwned(
  db: AppDb,
  userId: string,
  documentId: string,
): Promise<{ workId: string }> {
  const row = (
    await db
      .select({ workId: settingDocuments.workId })
      .from(settingDocuments)
      .innerJoin(works, eq(settingDocuments.workId, works.id))
      .where(and(eq(settingDocuments.id, documentId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("設定資料が見つかりません");
  return { workId: row.workId };
}

export async function listSettingDocuments(
  userId: string,
  workId: string,
): Promise<SettingDocumentRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  return listSettingDocumentsForWork(workId);
}

/**
 * 所有者確認済みの workId 用。呼び出し側で所有権を確認すること。
 */
export async function listSettingDocumentsForWork(workId: string): Promise<SettingDocumentRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(settingDocuments)
    // レイアウト設定は setting_documents に相乗りしている内部レコードなので一覧から除外する
    .where(and(eq(settingDocuments.workId, workId), ne(settingDocuments.sourceName, "__layout__")))
    .orderBy(desc(settingDocuments.updatedAt));
  return rows.map(toRow);
}

export async function getSettingDocument(
  userId: string,
  documentId: string,
): Promise<SettingDocumentRow | null> {
  const db = await getDb();
  await assertDocumentOwned(db, userId, documentId);
  const row = (
    await db.select().from(settingDocuments).where(eq(settingDocuments.id, documentId)).limit(1)
  )[0];
  return row ? toRow(row) : null;
}

/** 所有権チェックなし。AI 振り分けなど、直前に確認済みの用途向け */
export async function getSettingDocumentRaw(documentId: string): Promise<SettingDocumentRow | null> {
  const db = await getDb();
  const row = (
    await db.select().from(settingDocuments).where(eq(settingDocuments.id, documentId)).limit(1)
  )[0];
  return row ? toRow(row) : null;
}

export async function createSettingDocument(
  userId: string,
  workId: string,
  input: SettingDocumentInput,
): Promise<SettingDocumentRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const title = input.title.trim();
  if (title === "") throw new Error("タイトルは必須です");
  if (input.body.length > MAX_SETTING_BODY) {
    throw new Error(`本文が長すぎます(最大 ${MAX_SETTING_BODY.toLocaleString()} 文字)`);
  }
  const [row] = await db
    .insert(settingDocuments)
    .values({
      id: crypto.randomUUID(),
      workId,
      title,
      body: input.body,
      sourceName: input.sourceName?.trim() ?? "",
    })
    .returning();
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
  return toRow(row);
}

export async function updateSettingDocument(
  userId: string,
  documentId: string,
  input: SettingDocumentInput,
): Promise<SettingDocumentRow> {
  const db = await getDb();
  await assertDocumentOwned(db, userId, documentId);
  const title = input.title.trim();
  if (title === "") throw new Error("タイトルは必須です");
  if (input.body.length > MAX_SETTING_BODY) {
    throw new Error(`本文が長すぎます(最大 ${MAX_SETTING_BODY.toLocaleString()} 文字)`);
  }
  const [row] = await db
    .update(settingDocuments)
    .set({
      title,
      body: input.body,
      sourceName: input.sourceName?.trim() ?? "",
      updatedAt: new Date(),
    })
    .where(eq(settingDocuments.id, documentId))
    .returning();
  return toRow(row);
}

export async function markDocumentDistributed(
  userId: string,
  documentId: string,
): Promise<void> {
  const db = await getDb();
  await assertDocumentOwned(db, userId, documentId);
  await db
    .update(settingDocuments)
    .set({ distributedAt: new Date() })
    .where(eq(settingDocuments.id, documentId));
}

export async function deleteSettingDocument(userId: string, documentId: string): Promise<void> {
  const db = await getDb();
  await assertDocumentOwned(db, userId, documentId);
  await db.delete(settingDocuments).where(eq(settingDocuments.id, documentId));
}
