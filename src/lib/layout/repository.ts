/**
 * 作品レイアウトの永続化(サーバー用)。
 *
 * DB スキーマは変更しない。既存の setting_documents テーブルへ
 * 1作品1行だけ保存し、判別子として sourceName に "__layout__" を入れる。
 * - title: LAYOUT_DOC_TITLE(設定資料一覧に出ても意味が分かる名前)
 * - body : { version, ...WorkLayout } の JSON
 *
 * 将来 setting_documents に kind 列が増えた場合は、
 * getWorkLayout / saveWorkLayout の where 条件だけを差し替えれば移行できる。
 */

import { and, desc, eq } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { settingDocuments, works } from "@/lib/db/schema";
import {
  DEFAULT_LAYOUT,
  normalizeLayout,
  parseLayoutJson,
  serializeLayout,
  type WorkLayout,
} from "./types";

/** レイアウト保存行を識別する sourceName の予約値 */
export const LAYOUT_DOC_SOURCE = "__layout__";
/** 設定資料一覧に表示されたときの名前 */
export const LAYOUT_DOC_TITLE = "レイアウト設定";

type SettingDocumentRecord = typeof settingDocuments.$inferSelect;

/** 設定資料の一覧からレイアウト行を除外するための判定 */
export function isLayoutDocument(row: { sourceName: string }): boolean {
  return row.sourceName === LAYOUT_DOC_SOURCE;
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

async function findLayoutRow(
  db: AppDb,
  workId: string,
): Promise<SettingDocumentRecord | undefined> {
  const rows = await db
    .select()
    .from(settingDocuments)
    .where(
      and(
        eq(settingDocuments.workId, workId),
        eq(settingDocuments.sourceName, LAYOUT_DOC_SOURCE),
      ),
    )
    .orderBy(desc(settingDocuments.updatedAt))
    .limit(1);
  return rows[0];
}

/** 作品のレイアウトを読む。未保存なら既定値。作品が見つからない場合は例外 */
export async function getWorkLayout(userId: string, workId: string): Promise<WorkLayout> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const row = await findLayoutRow(db, workId);
  return row ? parseLayoutJson(row.body) : { ...DEFAULT_LAYOUT };
}

/**
 * 作品のレイアウトを保存する(正規化した値を返す)。
 * 作品の updatedAt は更新しない(スライダー操作で作品一覧の並びが動かないようにするため)。
 */
export async function saveWorkLayout(
  userId: string,
  workId: string,
  input: unknown,
): Promise<WorkLayout> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const layout = normalizeLayout(input);
  const body = serializeLayout(layout);
  const existing = await findLayoutRow(db, workId);
  if (existing) {
    await db
      .update(settingDocuments)
      .set({ body, updatedAt: new Date() })
      .where(eq(settingDocuments.id, existing.id));
  } else {
    await db.insert(settingDocuments).values({
      id: crypto.randomUUID(),
      workId,
      title: LAYOUT_DOC_TITLE,
      body,
      sourceName: LAYOUT_DOC_SOURCE,
    });
  }
  return layout;
}
