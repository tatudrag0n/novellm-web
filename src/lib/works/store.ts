import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { runBatch } from "@/lib/db/batch";
import { getEffectivePlan, planLimits } from "@/lib/billing/store";
import { docRevisions, unitDocs, units, works } from "@/lib/db/schema";
import { countChars, docToPlainText, type PMNode } from "@/lib/docText";
import { buildProvenanceUpsert, type ProvenanceHints } from "./provenance";
import { parseTags } from "./tags";
import {
  collectImageKeysForWork,
  deleteImagesBestEffort,
} from "@/lib/images/cleanup";
import type {
  DocState,
  RevisionReason,
  RevisionRow,
  UnitKind,
  UnitRow,
  WorkRow,
} from "./types";

export type { DocState, RevisionReason, RevisionRow, UnitKind, UnitRow, WorkRow } from "./types";

const REVISION_INTERVAL_MS = 10 * 60 * 1000;

function toWork(row: typeof works.$inferSelect): WorkRow {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    description: row.description ?? "",
    visibility: row.visibility === "public" ? "public" : "private",
    publicSlug: row.publicSlug ?? null,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    showProvenance: (row.showProvenance ?? 1) !== 0,
    genre: row.genre ?? "",
    lengthType: row.lengthType === "short" ? "short" : "long",
    tags: parseTags(row.tags),
    status: row.status === "completed" ? "completed" : "serializing",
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

async function assertUnitOwned(db: AppDb, userId: string, unitId: string): Promise<{ workId: string }> {
  const row = (
    await db
      .select({ workId: units.workId })
      .from(units)
      .innerJoin(works, eq(units.workId, works.id))
      .where(and(eq(units.id, unitId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("話が見つかりません");
  return { workId: row.workId };
}

export async function listWorks(userId: string): Promise<WorkRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(works)
    .where(eq(works.userId, userId))
    .orderBy(desc(works.updatedAt));
  return rows.map(toWork);
}

export async function createWork(
  userId: string,
  input: { title: string; author?: string },
): Promise<WorkRow> {
  const db = await getDb();
  const [row] = await db
    .insert(works)
    .values({ id: crypto.randomUUID(), userId, title: input.title.trim(), author: input.author?.trim() ?? "" })
    .returning();
  return toWork(row);
}

export async function getWork(userId: string, workId: string): Promise<WorkRow | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(works)
      .where(and(eq(works.id, workId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  return row ? toWork(row) : null;
}

export async function updateWork(
  userId: string,
  workId: string,
  input: { title?: string; author?: string },
): Promise<WorkRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const patch: { title?: string; author?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title === "") throw new Error("タイトルは必須です");
    patch.title = title;
  }
  if (input.author !== undefined) patch.author = input.author.trim();
  const [row] = await db.update(works).set(patch).where(eq(works.id, workId)).returning();
  return toWork(row);
}

export async function deleteWork(userId: string, workId: string): Promise<boolean> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  // 画像行は CASCADE で消えるが KV 実体は残るため、キーを先に集めて後で消す。
  // AI バックアップの退避画像は復元用に意図して残す(アカウント削除では消える)。
  const imageKeys = await collectImageKeysForWork(workId);
  await db.delete(works).where(and(eq(works.id, workId), eq(works.userId, userId)));
  await deleteImagesBestEffort(imageKeys);
  return true;
}

export async function listUnits(userId: string, workId: string): Promise<UnitRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  return listUnitsForWork(workId);
}

/**
 * 所有者確認済みの workId 用。呼び出し側で所有権を確認すること。
 * (getWork で確認済みの ID を渡す用途)
 */
export async function listUnitsForWork(workId: string): Promise<UnitRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: units.id,
      parentId: units.parentId,
      kind: units.kind,
      title: units.title,
      sortKey: units.sortKey,
      visibility: units.visibility,
      publishedAt: units.publishedAt,
      publishAt: units.publishAt,
      updatedAt: units.updatedAt,
      charCount: unitDocs.charCount,
      docUnitId: unitDocs.unitId,
    })
    .from(units)
    .leftJoin(unitDocs, eq(units.id, unitDocs.unitId))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parentId,
    kind: r.kind as UnitKind,
    title: r.title,
    sortKey: r.sortKey,
    charCount: r.charCount ?? 0,
    docExists: r.docUnitId !== null,
    visibility: r.visibility === "public" ? "public" : "private",
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    publishAt: r.publishAt ? r.publishAt.toISOString() : null,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

async function nextSortKey(db: AppDb, workId: string, parentId: string | null): Promise<string> {
  const where = parentId
    ? and(eq(units.workId, workId), eq(units.parentId, parentId))
    : and(eq(units.workId, workId), isNull(units.parentId));
  const siblings = await db.select({ sortKey: units.sortKey }).from(units).where(where);
  const max = siblings.reduce((m, s) => Math.max(m, parseInt(s.sortKey, 10) || 0), 0);
  return String(max + 10);
}

export async function createUnit(
  userId: string,
  workId: string,
  input: { kind: UnitKind; title?: string; parentId?: string | null },
): Promise<UnitRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const parentId = input.parentId ?? null;
  const [row] = await db
    .insert(units)
    .values({
      id: crypto.randomUUID(),
      workId,
      parentId,
      kind: input.kind,
      title: input.title?.trim() ?? "",
      sortKey: await nextSortKey(db, workId, parentId),
      // 巻・章は器なので公開が既定。話・場面は一話ずつ公開する前提で非公開が既定
      visibility:
        input.kind === "volume" || input.kind === "chapter" ? "public" : "private",
    })
    .returning();
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
  return {
    id: row.id,
    parentId: row.parentId,
    kind: row.kind as UnitKind,
    title: row.title,
    sortKey: row.sortKey,
    charCount: 0,
    docExists: false,
    visibility: row.visibility === "public" ? "public" : "private",
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    publishAt: null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateUnitTitle(
  userId: string,
  unitId: string,
  title: string,
): Promise<void> {
  const db = await getDb();
  const { workId } = await assertUnitOwned(db, userId, unitId);
  await db.update(units).set({ title: title.trim(), updatedAt: new Date() }).where(eq(units.id, unitId));
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
}

/**
 * 話の予約投稿を設定する（null で即時公開に戻す）。
 * 未来→現在以前への変更で作品が公開中なら、フォロワーへ更新通知を送る。
 */
export async function setUnitPublishAt(
  userId: string,
  unitId: string,
  publishAt: Date | null,
): Promise<void> {
  const db = await getDb();
  const { workId } = await assertUnitOwned(db, userId, unitId);
  const before = (
    await db
      .select({ publishAt: units.publishAt, title: units.title })
      .from(units)
      .where(eq(units.id, unitId))
      .limit(1)
  )[0];
  await db
    .update(units)
    .set({ publishAt, updatedAt: new Date() })
    .where(eq(units.id, unitId));
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));

  const wasFuture = before?.publishAt ? before.publishAt.getTime() > Date.now() : false;
  const isNowVisible = !publishAt || publishAt.getTime() <= Date.now();
  const work = (
    await db
      .select({ title: works.title, visibility: works.visibility })
      .from(works)
      .where(eq(works.id, workId))
      .limit(1)
  )[0];
  if (work?.visibility === "public") {
    // 予約の変更で公開対象の話が増減するので、証明スナップショットも追随させる
    const { refreshPublishedSnapshot } = await import("./publishing");
    await refreshPublishedSnapshot(db, workId);
    if (wasFuture && isNowVisible) {
      const unit = (
        await db
          .select({ visibility: units.visibility })
          .from(units)
          .where(eq(units.id, unitId))
          .limit(1)
      )[0];
      if (unit?.visibility === "public") {
        const { notifyFollowersOfUpdate } = await import("@/lib/social/store");
        await notifyFollowersOfUpdate(userId, workId, work.title, unitId, before?.title ?? "", db);
      }
    }
  }
}

/**
 * 話ごとの公開/非公開を切り替える（一話ずつ公開）。
 * 公開にすると祖先の巻・章も公開に揃える（器が非公開だと話が出ないため）。
 * 作品が公開中なら証明スナップショットを更新し、新たに読めるようになった話は
 * フォロワーへ通知する。作品自体が非公開の間は公開側には出ない。
 */
export async function setUnitVisibility(
  userId: string,
  unitId: string,
  visibility: "private" | "public",
): Promise<{ visibility: "private" | "public"; publishedAt: string | null }> {
  const db = await getDb();
  const { workId } = await assertUnitOwned(db, userId, unitId);
  const before = (
    await db
      .select({
        visibility: units.visibility,
        publishedAt: units.publishedAt,
        publishAt: units.publishAt,
        parentId: units.parentId,
        title: units.title,
      })
      .from(units)
      .where(eq(units.id, unitId))
      .limit(1)
  )[0];
  if (!before) throw new Error("話が見つかりません");
  const now = new Date();
  const publishedAt =
    visibility === "public" ? (before.publishedAt ?? now) : before.publishedAt;
  await db
    .update(units)
    .set({ visibility, publishedAt, updatedAt: now })
    .where(eq(units.id, unitId));

  if (visibility === "public") {
    // 祖先の巻・章を公開に揃える
    let cursor = before.parentId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const parent = (
        await db
          .select({ parentId: units.parentId, publishedAt: units.publishedAt })
          .from(units)
          .where(eq(units.id, cursor))
          .limit(1)
      )[0];
      if (!parent) break;
      await db
        .update(units)
        .set({
          visibility: "public",
          publishedAt: parent.publishedAt ?? now,
          updatedAt: now,
        })
        .where(eq(units.id, cursor));
      cursor = parent.parentId;
    }
  }
  await db.update(works).set({ updatedAt: now }).where(eq(works.id, workId));

  const work = (
    await db
      .select({ title: works.title, visibility: works.visibility })
      .from(works)
      .where(eq(works.id, workId))
      .limit(1)
  )[0];
  if (work?.visibility === "public" && before.visibility !== visibility) {
    const { refreshPublishedSnapshot } = await import("./publishing");
    await refreshPublishedSnapshot(db, workId);
    const scheduledFuture = before.publishAt ? before.publishAt.getTime() > Date.now() : false;
    if (visibility === "public" && !scheduledFuture) {
      const { notifyFollowersOfUpdate } = await import("@/lib/social/store");
      await notifyFollowersOfUpdate(userId, workId, work.title, unitId, before.title, db);
    }
  }
  return {
    visibility,
    publishedAt: publishedAt ? publishedAt.toISOString() : null,
  };
}

/** 話を別の親の下へ移動する(親を外す場合は parentId に null)。末尾に付け直す */
export async function moveUnit(
  userId: string,
  unitId: string,
  parentId: string | null,
): Promise<void> {
  const db = await getDb();
  const { workId } = await assertUnitOwned(db, userId, unitId);
  if (parentId !== null) {
    if (parentId === unitId) throw new Error("自分自身の下には移動できません");
    const parent = (
      await db.select({ workId: units.workId }).from(units).where(eq(units.id, parentId)).limit(1)
    )[0];
    if (!parent || parent.workId !== workId) throw new Error("移動先の親が見つかりません");
    // 循環防止: 移動先が自分の子孫なら不可
    let cursor: string | null = parentId;
    while (cursor !== null) {
      if (cursor === unitId) throw new Error("下位の話の下には移動できません");
      const row: { parentId: string | null } | undefined = (
        await db.select({ parentId: units.parentId }).from(units).where(eq(units.id, cursor)).limit(1)
      )[0];
      cursor = row?.parentId ?? null;
    }
  }
  const sortKey = await nextSortKey(db, workId, parentId);
  await db
    .update(units)
    .set({ parentId, sortKey, updatedAt: new Date() })
    .where(eq(units.id, unitId));
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
}

export async function deleteUnit(userId: string, unitId: string): Promise<void> {
  const db = await getDb();
  const { workId } = await assertUnitOwned(db, userId, unitId);
  const children = await db.select({ id: units.id }).from(units).where(eq(units.parentId, unitId));
  if (children.length > 0) {
    throw new Error("下位の章・話があるため削除できません。先に子を削除してください。");
  }
  await db.delete(units).where(eq(units.id, unitId));
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
}

export async function getUnitWorkId(userId: string, unitId: string): Promise<string> {
  const db = await getDb();
  return (await assertUnitOwned(db, userId, unitId)).workId;
}

export async function getDoc(userId: string, unitId: string): Promise<DocState | null> {
  const db = await getDb();
  await assertUnitOwned(db, userId, unitId);
  return getDocForOwnedUnit(unitId);
}
/**
 * 所有者確認済みの unitId 用。呼び出し側で所有権を確認すること。
 * (一覧取得で確認済みの ID を渡す用途)
 */
export async function getDocForOwnedUnit(unitId: string): Promise<DocState | null> {
  const db = await getDb();
  const row = (
    await db.select().from(unitDocs).where(eq(unitDocs.unitId, unitId)).limit(1)
  )[0];
  if (!row) return null;
  return {
    docJson: row.docJson,
    plainText: row.plainText,
    charCount: row.charCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDoc(docJson: string): { plainText: string; charCount: number } {
  let plainText: string;
  try {
    plainText = docToPlainText(JSON.parse(docJson) as PMNode);
  } catch (e) {
    throw new Error(`本文データが不正です: ${(e as Error).message}`);
  }
  return { plainText, charCount: countChars(plainText) };
}

/**
 * 保存に必要な情報を 1 クエリでまとめて取る。
 * 所有権チェックと「最後の履歴」の参照を分けると D1 の往復が増えるため。
 */
async function loadUnitForSave(
  db: AppDb,
  userId: string,
  unitId: string,
): Promise<{
  workId: string;
  lastRevisionAt: number | null;
  lastRevisionCharCount: number | null;
}> {
  const row = (
    await db
      .select({
        workId: units.workId,
        lastRevisionAt: sql<number | null>`(
          SELECT created_at FROM doc_revisions
          WHERE unit_id = ${unitId}
          ORDER BY created_at DESC LIMIT 1
        )`,
        lastRevisionCharCount: sql<number | null>`(
          SELECT char_count FROM doc_revisions
          WHERE unit_id = ${unitId}
          ORDER BY created_at DESC LIMIT 1
        )`,
      })
      .from(units)
      .innerJoin(works, eq(units.workId, works.id))
      .where(and(eq(units.id, unitId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("話が見つかりません");
  return row;
}

export async function saveDoc(
  userId: string,
  unitId: string,
  docJson: string,
  reason: RevisionReason = "auto",
  hints?: ProvenanceHints,
): Promise<DocState> {
  const db = await getDb();
  const { workId, lastRevisionAt, lastRevisionCharCount } = await loadUnitForSave(
    db,
    userId,
    unitId,
  );
  const { plainText, charCount } = parseDoc(docJson);
  const nowSec = Math.floor(Date.now() / 1000);
  const now = new Date(nowSec * 1000);

  const intervalOk =
    lastRevisionAt === null || nowSec - lastRevisionAt >= REVISION_INTERVAL_MS / 1000;
  const contentChanged = lastRevisionCharCount === null || lastRevisionCharCount !== charCount;

  // 来歴（AI 生成度）は保存のたびに段落単位で更新する。失敗しても保存自体は止めない
  let provenanceQuery: unknown = null;
  try {
    provenanceQuery = await buildProvenanceUpsert(db, unitId, plainText, reason, hints);
  } catch {
    provenanceQuery = null;
  }

  const queries: unknown[] = [
    db
      .insert(unitDocs)
      .values({ unitId, docJson, plainText, charCount, updatedAt: now })
      .onConflictDoUpdate({
        target: unitDocs.unitId,
        set: { docJson, plainText, charCount, updatedAt: now },
      }),
    db.update(works).set({ updatedAt: now }).where(eq(works.id, workId)),
  ];
  if (provenanceQuery) queries.push(provenanceQuery);
  if (reason !== "auto" || (intervalOk && contentChanged)) {
    queries.push(
      db.insert(docRevisions).values({
        id: crypto.randomUUID(),
        unitId,
        docJson,
        plainText,
        charCount,
        reason,
      }),
    );
  }
  await runBatch(db, queries);

  return { docJson, plainText, charCount, updatedAt: now.toISOString() };
}

export async function listRevisions(userId: string, unitId: string): Promise<RevisionRow[]> {
  const db = await getDb();
  await assertUnitOwned(db, userId, unitId);
  const plan = await getEffectivePlan(userId);
  const limit = planLimits(plan).revisions ?? 100;
  const rows = await db
    .select({
      id: docRevisions.id,
      reason: docRevisions.reason,
      charCount: docRevisions.charCount,
      createdAt: docRevisions.createdAt,
    })
    .from(docRevisions)
    .where(eq(docRevisions.unitId, unitId))
    .orderBy(desc(docRevisions.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    reason: r.reason as RevisionReason,
    charCount: r.charCount,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function restoreRevision(
  userId: string,
  unitId: string,
  revisionId: string,
): Promise<DocState> {
  const db = await getDb();
  await assertUnitOwned(db, userId, unitId);
  const rev = (
    await db
      .select()
      .from(docRevisions)
      .where(and(eq(docRevisions.id, revisionId), eq(docRevisions.unitId, unitId)))
      .limit(1)
  )[0];
  if (!rev) throw new Error("履歴が見つかりません");

  const current = (
    await db.select().from(unitDocs).where(eq(unitDocs.unitId, unitId)).limit(1)
  )[0];
  if (current) {
    await db.insert(docRevisions).values({
      id: crypto.randomUUID(),
      unitId,
      docJson: current.docJson,
      plainText: current.plainText,
      charCount: current.charCount,
      reason: "auto",
    });
  }
  return saveDoc(userId, unitId, rev.docJson, "restore");
}
