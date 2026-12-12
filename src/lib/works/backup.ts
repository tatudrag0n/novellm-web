/**
 * 作品バックアップの書き出し / 復元。
 *
 * 形式は version 1。1 ファイルに複数作品をまとめられる。
 *
 * ```json
 * {
 *   "version": 1,
 *   "exportedAt": "2026-01-01T00:00:00.000Z",
 *   "works": [
 *     {
 *       "work": { "id": "...", "title": "...", "author": "...", "createdAt": "...", "updatedAt": "..." },
 *       "units": [{ "id": "...", "parentId": null, "kind": "episode", "title": "...", "sortKey": "10" }],
 *       "docs": [{ "unitId": "...", "docJson": "{\"type\":\"doc\"...}", "plainText": "...", "charCount": 12 }],
 *       "revisions": [{ "unitId": "...", "docJson": "...", "reason": "manual", "createdAt": "..." }],
 *       "characters": [], "worldTerms": [], "timelinePoints": [], "expressions": [], "settingDocuments": []
 *     }
 *   ]
 * }
 * ```
 *
 * 復元では ID を採番し直す(unit の親子関係と sortKey は維持)。
 * rubyPresets はテーブルが存在する場合のみ書き出す(存在しない環境では省略)。
 */

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, type AppDb } from "@/lib/db";
import { runBatchChunked, selectInChunks } from "@/lib/db/batch";
import {
  characters,
  docRevisions,
  expressions,
  settingDocuments,
  timelinePoints,
  unitDocs,
  units,
  worldTerms,
  works,
} from "@/lib/db/schema";
import { countChars, docToPlainText, type PMNode } from "@/lib/docText";
import type { RevisionReason, UnitKind } from "./types";

export const BACKUP_VERSION = 1 as const;
/** インポート JSON のサイズ上限(バイト)。API 側で request 本文に適用する */
export const BACKUP_MAX_BYTES = 10 * 1024 * 1024;
/** D1 / SQLite のクエリ数を抑えるための 1 バッチあたりの行数 */
const INSERT_CHUNK = 40;

export type ImportMode = "new" | "overwrite";

export interface BackupWork {
  id: string;
  title: string;
  author: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BackupUnit {
  id: string;
  parentId: string | null;
  kind: UnitKind;
  title: string;
  sortKey: string;
  visibility?: "private" | "public";
  publishedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BackupDoc {
  unitId: string;
  docJson: string;
  plainText?: string;
  charCount?: number;
  updatedAt?: string;
}

export interface BackupRevision {
  unitId: string;
  docJson: string;
  plainText?: string;
  charCount?: number;
  reason: RevisionReason;
  createdAt?: string;
}

export interface BackupCharacter {
  name: string;
  kana: string;
  aliases: string;
  color: string | null;
  role: string;
  age: string;
  appearance: string;
  personality: string;
  background: string;
  notes: string;
  isActive: number;
}

export interface BackupWorldTerm {
  term: string;
  reading: string;
  category: string;
  description: string;
  notes: string;
}

export interface BackupTimelinePoint {
  title: string;
  dateLabel: string;
  description: string;
  sortKey: string;
}

export interface BackupExpression {
  text: string;
  type: "metaphor" | "emotion" | "scene" | "action" | "other";
  intensity: number;
  emotionTags: string;
  sceneTags: string;
  usageConditions: string;
  avoidConditions: string;
  targetCharIds: string;
  sourceMemo: string;
  isFixed: number;
}

export interface BackupSettingDocument {
  title: string;
  body: string;
  sourceName: string;
  distributedAt: string | null;
}

export interface BackupWorkBundle {
  work: BackupWork;
  units: BackupUnit[];
  docs: BackupDoc[];
  revisions: BackupRevision[];
  characters: BackupCharacter[];
  worldTerms: BackupWorldTerm[];
  timelinePoints: BackupTimelinePoint[];
  expressions: BackupExpression[];
  settingDocuments: BackupSettingDocument[];
  rubyPresets?: unknown[];
}

export interface BackupFile {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  works: BackupWorkBundle[];
}

// ---------------------------------------------------------------------------
// zod スキーマ(壊れた JSON でも復元できる範囲で通す)
// ---------------------------------------------------------------------------

const isoString = z.string().min(1).max(64);

/** 文字列 or 文字列配列のどちらでも受け取り、DB の text 列(JSON文字列)へ寄せる */
const jsonText = z.union([z.string().max(4000), z.array(z.string().max(2000))]).optional();

function toJsonText(value: string | string[] | undefined, fallback = "[]"): string {
  if (value === undefined) return fallback;
  return typeof value === "string" ? value : JSON.stringify(value);
}

const workSchema = z.object({
  id: z.string().min(1).max(100).optional(),
  title: z.string().max(500).default(""),
  author: z.string().max(500).default(""),
  createdAt: isoString.optional(),
  updatedAt: isoString.optional(),
});

const unitSchema = z.object({
  id: z.string().min(1).max(100),
  parentId: z.string().min(1).max(100).nullable().optional(),
  kind: z.enum(["volume", "chapter", "episode", "scene"]).catch("episode"),
  title: z.string().max(500).default(""),
  sortKey: z.string().min(1).max(50).catch("10"),
  visibility: z.enum(["private", "public"]).catch("private").optional(),
  publishedAt: isoString.optional(),
  createdAt: isoString.optional(),
  updatedAt: isoString.optional(),
});

const docSchema = z.object({
  unitId: z.string().min(1).max(100),
  docJson: z.string().min(2),
  plainText: z.string().optional(),
  charCount: z.number().int().min(0).optional(),
  updatedAt: isoString.optional(),
});

const revisionSchema = z.object({
  unitId: z.string().min(1).max(100),
  docJson: z.string().min(2),
  plainText: z.string().optional(),
  charCount: z.number().int().min(0).optional(),
  reason: z.enum(["auto", "manual", "restore", "ai_adopt"]).catch("manual"),
  createdAt: isoString.optional(),
});

const characterSchema = z.object({
  name: z.string().min(1).max(200),
  kana: z.string().max(200).default(""),
  aliases: jsonText,
  color: z.string().max(50).nullable().optional(),
  role: z.string().max(2000).default(""),
  age: z.string().max(200).default(""),
  appearance: z.string().max(20000).default(""),
  personality: z.string().max(20000).default(""),
  background: z.string().max(20000).default(""),
  notes: z.string().max(20000).default(""),
  isActive: z.number().int().min(0).max(1).default(1),
});

const worldTermSchema = z.object({
  term: z.string().min(1).max(200),
  reading: z.string().max(200).default(""),
  category: z.string().max(200).default(""),
  description: z.string().max(20000).default(""),
  notes: z.string().max(20000).default(""),
});

const timelinePointSchema = z.object({
  title: z.string().min(1).max(200),
  dateLabel: z.string().max(200).default(""),
  description: z.string().max(20000).default(""),
  sortKey: z.string().max(50).default(""),
});

const expressionSchema = z.object({
  text: z.string().min(1).max(2000),
  type: z.enum(["metaphor", "emotion", "scene", "action", "other"]).catch("other"),
  intensity: z.number().int().min(1).max(5).default(3),
  emotionTags: jsonText,
  sceneTags: jsonText,
  usageConditions: z.string().max(20000).default(""),
  avoidConditions: z.string().max(20000).default(""),
  targetCharIds: jsonText,
  sourceMemo: z.string().max(20000).default(""),
  isFixed: z.number().int().min(0).max(1).default(0),
});

const settingDocumentSchema = z.object({
  title: z.string().min(1).max(500),
  body: z.string().max(1_000_000).default(""),
  sourceName: z.string().max(500).default(""),
  distributedAt: isoString.nullable().optional(),
});

const bundleSchema = z.object({
  work: workSchema,
  units: z.array(unitSchema).default([]),
  docs: z.array(docSchema).default([]),
  revisions: z.array(revisionSchema).default([]),
  characters: z.array(characterSchema).default([]),
  worldTerms: z.array(worldTermSchema).default([]),
  timelinePoints: z.array(timelinePointSchema).default([]),
  expressions: z.array(expressionSchema).default([]),
  settingDocuments: z.array(settingDocumentSchema).default([]),
  rubyPresets: z.array(z.unknown()).optional(),
});

const fileSchema = z.object({
  version: z.number().int(),
  exportedAt: z.string().max(64).optional(),
  works: z.array(bundleSchema).max(1000),
});

function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "不明なエラー";
  const path = issue.path.map((p) => String(p)).join(".");
  return path === "" ? issue.message : `${path}: ${issue.message}`;
}

/**
 * JSON を検証して正規化する。version 1 以外は日本語メッセージで拒否する。
 * 不正な場合は Error を投げる(呼び出し側で 400 に変換する)。
 */
export function parseBackup(input: unknown): BackupFile {
  if (typeof input !== "object" || input === null) {
    throw new Error("バックアップの形式が不正です(JSON オブジェクトではありません)");
  }
  const parsed = fileSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`バックアップの形式が不正です(${describeIssue(parsed.error)})`);
  }
  if (parsed.data.version !== BACKUP_VERSION) {
    throw new Error(
      `未対応のバックアップ形式です(version ${String(parsed.data.version)} / 対応: ${BACKUP_VERSION})`,
    );
  }
  return {
    version: BACKUP_VERSION,
    exportedAt: parsed.data.exportedAt ?? new Date().toISOString(),
    works: parsed.data.works.map((bundle) => normalizeBundle(bundle)),
  };
}

type ParsedBundle = z.infer<typeof bundleSchema>;

function normalizeBundle(bundle: ParsedBundle): BackupWorkBundle {
  const unitIds = new Set(bundle.units.map((unit) => unit.id));
  return {
    work: {
      id: bundle.work.id ?? "",
      title: bundle.work.title,
      author: bundle.work.author,
      createdAt: bundle.work.createdAt,
      updatedAt: bundle.work.updatedAt,
    },
    units: bundle.units.map((unit, index) => ({
      id: unit.id,
      // 親が同梱されていない場合はルート扱い
      parentId: unit.parentId && unitIds.has(unit.parentId) ? unit.parentId : null,
      kind: unit.kind as UnitKind,
      title: unit.title,
      sortKey: unit.sortKey === "" ? String((index + 1) * 10) : unit.sortKey,
      visibility: unit.visibility,
      publishedAt: unit.publishedAt,
      createdAt: unit.createdAt,
      updatedAt: unit.updatedAt,
    })),
    docs: bundle.docs.filter((doc) => unitIds.has(doc.unitId)),
    revisions: bundle.revisions.filter((revision) => unitIds.has(revision.unitId)),
    characters: bundle.characters.map((character) => ({
      name: character.name,
      kana: character.kana,
      aliases: toJsonText(character.aliases),
      color: character.color ?? null,
      role: character.role,
      age: character.age,
      appearance: character.appearance,
      personality: character.personality,
      background: character.background,
      notes: character.notes,
      isActive: character.isActive,
    })),
    worldTerms: bundle.worldTerms,
    timelinePoints: bundle.timelinePoints.map((point, index) => ({
      ...point,
      sortKey: point.sortKey === "" ? String((index + 1) * 10) : point.sortKey,
    })),
    expressions: bundle.expressions.map((expression) => ({
      text: expression.text,
      type: expression.type,
      intensity: expression.intensity,
      emotionTags: toJsonText(expression.emotionTags),
      sceneTags: toJsonText(expression.sceneTags),
      usageConditions: expression.usageConditions,
      avoidConditions: expression.avoidConditions,
      targetCharIds: toJsonText(expression.targetCharIds),
      sourceMemo: expression.sourceMemo,
      isFixed: expression.isFixed,
    })),
    settingDocuments: bundle.settingDocuments.map((document) => ({
      title: document.title,
      body: document.body,
      sourceName: document.sourceName,
      distributedAt: document.distributedAt ?? null,
    })),
    ...(bundle.rubyPresets ? { rubyPresets: bundle.rubyPresets } : {}),
  };
}

// ---------------------------------------------------------------------------
// 純粋関数(テスト対象)
// ---------------------------------------------------------------------------

/** バックアップを 1 ファイルにまとめる */
export function buildBackupFile(
  bundles: BackupWorkBundle[],
  exportedAt: string = new Date().toISOString(),
): BackupFile {
  return { version: BACKUP_VERSION, exportedAt, works: bundles };
}

/** ダウンロードファイル名を作る */
export function backupFileName(now: Date = new Date(), label?: string): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const safe = (label ?? "all").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
  return `novellm-backup-${safe}-${stamp}.json`;
}

/**
 * 親ユニットを先に並べ替える(自己参照 FK があるため、挿入順が重要)。
 * 親が見つからない・循環している場合はルートとして扱い、必ず全件を返す。
 */
export function sortUnitsParentsFirst(list: BackupUnit[]): BackupUnit[] {
  const ids = new Set(list.map((unit) => unit.id));
  const remaining = [...list];
  const sorted: BackupUnit[] = [];
  const placed = new Set<string>();

  let guard = list.length + 1;
  while (remaining.length > 0 && guard-- > 0) {
    let progressed = false;
    for (let i = 0; i < remaining.length; i++) {
      const unit = remaining[i];
      const parentId = unit.parentId ?? null;
      const ready = parentId === null || !ids.has(parentId) || placed.has(parentId);
      if (!ready) continue;
      sorted.push(unit);
      placed.add(unit.id);
      remaining.splice(i, 1);
      progressed = true;
      break;
    }
    if (!progressed) break;
  }
  // 循環している残りは元の順序で末尾に回す
  return [...sorted, ...remaining];
}

export interface RemappedUnit extends BackupUnit {
  newId: string;
  newParentId: string | null;
}

/**
 * unit ID を採番し直す。親子関係は新しい ID へ張り替える。
 * 親が同梱されていない unit はルート(null)にする。
 */
export function remapUnitIds(
  list: BackupUnit[],
  generateId: () => string = () => crypto.randomUUID(),
): { units: RemappedUnit[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  for (const unit of list) idMap.set(unit.id, generateId());
  const remapped = list.map((unit) => ({
    ...unit,
    newId: idMap.get(unit.id) ?? generateId(),
    newParentId: unit.parentId ? (idMap.get(unit.parentId) ?? null) : null,
  }));
  return { units: remapped, idMap };
}

/** docJson から平文と文字数を計算し直す(壊れている場合は渡された値で補う) */
export function recomputeDocStats(doc: Pick<BackupDoc, "docJson" | "plainText" | "charCount">): {
  plainText: string;
  charCount: number;
} {
  try {
    const plainText = docToPlainText(JSON.parse(doc.docJson) as PMNode);
    return { plainText, charCount: countChars(plainText) };
  } catch {
    const plainText = doc.plainText ?? "";
    return { plainText, charCount: doc.charCount ?? countChars(plainText) };
  }
}

/** 参照先 unit が存在しない doc を落とす */
export function filterOrphanDocs(docs: BackupDoc[], unitIdMap: Map<string, string>): BackupDoc[] {
  return docs.filter((doc) => unitIdMap.has(doc.unitId));
}

/** 参照先 unit が存在しない revision を落とす */
export function filterOrphanRevisions(
  revisions: BackupRevision[],
  unitIdMap: Map<string, string>,
): BackupRevision[] {
  return revisions.filter((revision) => unitIdMap.has(revision.unitId));
}

function toDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

async function insertChunked(
  db: AppDb,
  count: number,
  build: (index: number) => unknown,
): Promise<void> {
  for (let start = 0; start < count; start += INSERT_CHUNK) {
    const queries: unknown[] = [];
    for (let i = start; i < Math.min(start + INSERT_CHUNK, count); i++) {
      queries.push(build(i));
    }
    // batch を分割すると 1 回ごとにトランザクションが分かれる(全体の原子性は下がる)が、
    // 1 回の batch が大きくなりすぎるのを避けるため上限つきで実行する。
    await runBatchChunked(db, queries, INSERT_CHUNK);
  }
}

// ---------------------------------------------------------------------------
// 書き出し
// ---------------------------------------------------------------------------

type RubyPresetRow = { workId?: unknown };

/**
 * ruby_presets テーブルは環境によって存在しないため、スキーマに定義がある場合のみ読む。
 * 失敗しても他のバックアップを止めない。
 */
async function loadRubyPresets(
  db: AppDb,
  workIds: string[],
): Promise<Map<string, unknown[]> | undefined> {
  try {
    const schemaModule = (await import("@/lib/db/schema")) as unknown as Record<string, unknown>;
    const table = schemaModule.rubyPresets;
    if (!table) return undefined;
    const rows = (await db.select().from(table as never)) as unknown as RubyPresetRow[];
    const byWork = new Map<string, unknown[]>();
    for (const row of rows) {
      const workId = typeof row.workId === "string" ? row.workId : null;
      if (!workId || !workIds.includes(workId)) continue;
      const list = byWork.get(workId) ?? [];
      list.push(row);
      byWork.set(workId, list);
    }
    return byWork;
  } catch {
    return undefined;
  }
}

async function loadBundles(db: AppDb, userId: string, workIds: string[]): Promise<BackupWorkBundle[]> {
  if (workIds.length === 0) return [];

  const workRows = await selectInChunks(workIds, (chunk) =>
    db
      .select()
      .from(works)
      .where(and(eq(works.userId, userId), inArray(works.id, chunk))),
  );

  const unitRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(units).where(inArray(units.workId, chunk)),
  );
  const unitIds = unitRows.map((row) => row.id);

  const docRows = await selectInChunks(unitIds, (chunk) =>
    db.select().from(unitDocs).where(inArray(unitDocs.unitId, chunk)),
  );
  const revisionRows = await selectInChunks(unitIds, (chunk) =>
    db.select().from(docRevisions).where(inArray(docRevisions.unitId, chunk)),
  );
  const characterRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(characters).where(inArray(characters.workId, chunk)),
  );
  const termRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(worldTerms).where(inArray(worldTerms.workId, chunk)),
  );
  const timelineRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(timelinePoints).where(inArray(timelinePoints.workId, chunk)),
  );
  const expressionRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(expressions).where(inArray(expressions.workId, chunk)),
  );
  const settingRows = await selectInChunks(workIds, (chunk) =>
    db.select().from(settingDocuments).where(inArray(settingDocuments.workId, chunk)),
  );
  const rubyByWork = await loadRubyPresets(db, workIds);

  const unitsByWork = new Map<string, typeof unitRows>();
  for (const row of unitRows) {
    const list = unitsByWork.get(row.workId) ?? [];
    list.push(row);
    unitsByWork.set(row.workId, list);
  }

  return workRows.map((work) => {
    const workUnits = (unitsByWork.get(work.id) ?? []).sort((a, b) =>
      a.sortKey.localeCompare(b.sortKey, "en", { numeric: true }),
    );
    const workUnitIds = new Set(workUnits.map((unit) => unit.id));
    return {
      work: {
        id: work.id,
        title: work.title,
        author: work.author,
        createdAt: work.createdAt.toISOString(),
        updatedAt: work.updatedAt.toISOString(),
      },
      units: workUnits.map((unit) => ({
        id: unit.id,
        parentId: unit.parentId ?? null,
        kind: unit.kind as UnitKind,
        title: unit.title,
        sortKey: unit.sortKey,
        visibility: unit.visibility === "public" ? "public" : "private",
        publishedAt: unit.publishedAt?.toISOString(),
        createdAt: unit.createdAt.toISOString(),
        updatedAt: unit.updatedAt.toISOString(),
      })),
      docs: docRows
        .filter((row) => workUnitIds.has(row.unitId))
        .map((row) => ({
          unitId: row.unitId,
          docJson: row.docJson,
          plainText: row.plainText,
          charCount: row.charCount,
          updatedAt: row.updatedAt.toISOString(),
        })),
      revisions: revisionRows
        .filter((row) => workUnitIds.has(row.unitId))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((row) => ({
          unitId: row.unitId,
          docJson: row.docJson,
          reason: row.reason as RevisionReason,
          plainText: row.plainText,
          charCount: row.charCount,
          createdAt: row.createdAt.toISOString(),
        })),
      characters: characterRows
        .filter((row) => row.workId === work.id)
        .map((row) => ({
          name: row.name,
          kana: row.kana,
          aliases: row.aliases,
          color: row.color ?? null,
          role: row.role,
          age: row.age,
          appearance: row.appearance,
          personality: row.personality,
          background: row.background,
          notes: row.notes,
          isActive: row.isActive,
        })),
      worldTerms: termRows
        .filter((row) => row.workId === work.id)
        .map((row) => ({
          term: row.term,
          reading: row.reading,
          category: row.category,
          description: row.description,
          notes: row.notes,
        })),
      timelinePoints: timelineRows
        .filter((row) => row.workId === work.id)
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey, "en", { numeric: true }))
        .map((row) => ({
          title: row.title,
          dateLabel: row.dateLabel,
          description: row.description,
          sortKey: row.sortKey,
        })),
      expressions: expressionRows
        .filter((row) => row.workId === work.id)
        .map((row) => ({
          text: row.text,
          type: row.type,
          intensity: row.intensity,
          emotionTags: row.emotionTags,
          sceneTags: row.sceneTags,
          usageConditions: row.usageConditions,
          avoidConditions: row.avoidConditions,
          targetCharIds: row.targetCharIds,
          sourceMemo: row.sourceMemo,
          isFixed: row.isFixed,
        })),
      settingDocuments: settingRows
        .filter((row) => row.workId === work.id)
        .map((row) => ({
          title: row.title,
          body: row.body,
          sourceName: row.sourceName,
          distributedAt: row.distributedAt ? row.distributedAt.toISOString() : null,
        })),
      ...(rubyByWork?.get(work.id) ? { rubyPresets: rubyByWork.get(work.id) } : {}),
    };
  });
}

/** 作品 1 件を書き出す。所有者でない場合は Error を投げる */
export async function exportWorkBackup(workId: string, userId: string): Promise<BackupFile> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.id, workId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("作品が見つかりません");
  const bundles = await loadBundles(db, userId, [workId]);
  return buildBackupFile(bundles);
}

/** ユーザーの全作品を書き出す */
export async function exportAllBackup(userId: string): Promise<BackupFile> {
  const db = await getDb();
  const ids = (await db.select({ id: works.id }).from(works).where(eq(works.userId, userId))).map(
    (row) => row.id,
  );
  const bundles = await loadBundles(db, userId, ids);
  return buildBackupFile(bundles);
}

// ---------------------------------------------------------------------------
// 復元
// ---------------------------------------------------------------------------

export interface ImportResult {
  imported: number;
  failed: string[];
}

async function clearWorkChildren(db: AppDb, workId: string): Promise<void> {
  // 削除も同様に分割して batch を呼ぶ(原子性は batch 単位に分かれる)
  await runBatchChunked(db, [
    db.delete(characters).where(eq(characters.workId, workId)),
    db.delete(worldTerms).where(eq(worldTerms.workId, workId)),
    db.delete(timelinePoints).where(eq(timelinePoints.workId, workId)),
    db.delete(expressions).where(eq(expressions.workId, workId)),
    db.delete(settingDocuments).where(eq(settingDocuments.workId, workId)),
    // units の削除で unit_docs / doc_revisions は cascade 削除される
    db.delete(units).where(eq(units.workId, workId)),
  ]);
}

async function resolveWorkId(
  db: AppDb,
  userId: string,
  bundle: BackupWorkBundle,
  mode: ImportMode,
): Promise<string> {
  const now = new Date();
  if (mode === "overwrite" && bundle.work.id !== "") {
    const existing = (
      await db
        .select({ id: works.id })
        .from(works)
        .where(and(eq(works.id, bundle.work.id), eq(works.userId, userId)))
        .limit(1)
    )[0];
    if (existing) {
      await clearWorkChildren(db, existing.id);
      await db
        .update(works)
        .set({ title: bundle.work.title, author: bundle.work.author, updatedAt: now })
        .where(eq(works.id, existing.id));
      return existing.id;
    }
  }
  const id = crypto.randomUUID();
  await db.insert(works).values({
    id,
    userId,
    title: bundle.work.title.trim() === "" ? "無題" : bundle.work.title,
    author: bundle.work.author,
    createdAt: toDate(bundle.work.createdAt, now),
    updatedAt: toDate(bundle.work.updatedAt, now),
  });
  return id;
}

async function importBundle(
  db: AppDb,
  userId: string,
  bundle: BackupWorkBundle,
  mode: ImportMode,
): Promise<void> {
  const now = new Date();
  const workId = await resolveWorkId(db, userId, bundle, mode);

  // --- 話(unit) ---
  const ordered = sortUnitsParentsFirst(bundle.units);
  const { units: remapped, idMap } = remapUnitIds(ordered);
  await insertChunked(db, remapped.length, (index) => {
    const unit = remapped[index];
    return db.insert(units).values({
      id: unit.newId,
      workId,
      parentId: unit.newParentId,
      kind: unit.kind,
      title: unit.title,
      sortKey: unit.sortKey,
      visibility: unit.visibility ?? "private",
      publishedAt: unit.publishedAt ? toDate(unit.publishedAt, now) : null,
      createdAt: toDate(unit.createdAt, now),
      updatedAt: toDate(unit.updatedAt, now),
    });
  });

  // --- 本文 ---
  const docs = filterOrphanDocs(bundle.docs, idMap);
  await insertChunked(db, docs.length, (index) => {
    const doc = docs[index];
    const stats = recomputeDocStats(doc);
    return db.insert(unitDocs).values({
      unitId: idMap.get(doc.unitId) ?? doc.unitId,
      docJson: doc.docJson,
      plainText: stats.plainText,
      charCount: stats.charCount,
      updatedAt: toDate(doc.updatedAt, now),
    });
  });

  // --- 履歴 ---
  const revisions = filterOrphanRevisions(bundle.revisions, idMap);
  await insertChunked(db, revisions.length, (index) => {
    const revision = revisions[index];
    const stats = recomputeDocStats(revision);
    return db.insert(docRevisions).values({
      id: crypto.randomUUID(),
      unitId: idMap.get(revision.unitId) ?? revision.unitId,
      docJson: revision.docJson,
      plainText: stats.plainText,
      charCount: stats.charCount,
      reason: revision.reason,
      createdAt: toDate(revision.createdAt, now),
    });
  });

  // --- 設定・人物・用語・時系列・表現 ---
  await insertChunked(db, bundle.characters.length, (index) => {
    const character = bundle.characters[index];
    return db.insert(characters).values({
      id: crypto.randomUUID(),
      workId,
      name: character.name,
      kana: character.kana,
      aliases: character.aliases,
      color: character.color,
      role: character.role,
      age: character.age,
      appearance: character.appearance,
      personality: character.personality,
      background: character.background,
      notes: character.notes,
      isActive: character.isActive,
      createdAt: now,
      updatedAt: now,
    });
  });

  await insertChunked(db, bundle.worldTerms.length, (index) => {
    const term = bundle.worldTerms[index];
    return db.insert(worldTerms).values({
      id: crypto.randomUUID(),
      workId,
      term: term.term,
      reading: term.reading,
      category: term.category,
      description: term.description,
      notes: term.notes,
      createdAt: now,
      updatedAt: now,
    });
  });

  await insertChunked(db, bundle.timelinePoints.length, (index) => {
    const point = bundle.timelinePoints[index];
    return db.insert(timelinePoints).values({
      id: crypto.randomUUID(),
      workId,
      title: point.title,
      dateLabel: point.dateLabel,
      description: point.description,
      sortKey: point.sortKey,
      createdAt: now,
      updatedAt: now,
    });
  });

  await insertChunked(db, bundle.expressions.length, (index) => {
    const expression = bundle.expressions[index];
    return db.insert(expressions).values({
      id: crypto.randomUUID(),
      workId,
      text: expression.text,
      type: expression.type,
      intensity: expression.intensity,
      emotionTags: expression.emotionTags,
      sceneTags: expression.sceneTags,
      usageConditions: expression.usageConditions,
      avoidConditions: expression.avoidConditions,
      targetCharIds: expression.targetCharIds,
      sourceMemo: expression.sourceMemo,
      isFixed: expression.isFixed,
      createdAt: now,
      updatedAt: now,
    });
  });

  await insertChunked(db, bundle.settingDocuments.length, (index) => {
    const document = bundle.settingDocuments[index];
    return db.insert(settingDocuments).values({
      id: crypto.randomUUID(),
      workId,
      title: document.title,
      body: document.body,
      sourceName: document.sourceName,
      distributedAt: document.distributedAt ? toDate(document.distributedAt, now) : null,
      createdAt: now,
      updatedAt: now,
    });
  });

  await db.update(works).set({ updatedAt: now }).where(eq(works.id, workId));
}

/**
 * バックアップ JSON を復元する。
 * - mode "new": 常に新しい作品として作成する
 * - mode "overwrite": バックアップ内の作品 ID が自分の作品と一致すれば、その作品の中身を置き換える
 *
 * 作品単位で失敗を集め、成功件数と失敗理由を返す(全体はロールバックしない)。
 */
export async function importBackup(
  json: unknown,
  userId: string,
  opts: { mode: ImportMode },
): Promise<ImportResult> {
  const backup = parseBackup(json);
  const db = await getDb();
  const failed: string[] = [];
  let imported = 0;

  for (const bundle of backup.works) {
    try {
      await importBundle(db, userId, bundle, opts.mode);
      imported++;
    } catch (e) {
      const label = bundle.work.title.trim() === "" ? "(無題)" : bundle.work.title;
      failed.push(`作品「${label}」: ${(e as Error).message}`);
    }
  }
  return { imported, failed };
}

/** プレビュー用の件数集計(API・画面の両方から使える純粋関数) */
export function summarizeBackup(backup: BackupFile): {
  works: number;
  units: number;
  revisions: number;
  characters: number;
  worldTerms: number;
  timelinePoints: number;
  expressions: number;
  settingDocuments: number;
} {
  return backup.works.reduce(
    (acc, bundle) => ({
      works: acc.works + 1,
      units: acc.units + bundle.units.length,
      revisions: acc.revisions + bundle.revisions.length,
      characters: acc.characters + bundle.characters.length,
      worldTerms: acc.worldTerms + bundle.worldTerms.length,
      timelinePoints: acc.timelinePoints + bundle.timelinePoints.length,
      expressions: acc.expressions + bundle.expressions.length,
      settingDocuments: acc.settingDocuments + bundle.settingDocuments.length,
    }),
    {
      works: 0,
      units: 0,
      revisions: 0,
      characters: 0,
      worldTerms: 0,
      timelinePoints: 0,
      expressions: 0,
      settingDocuments: 0,
    },
  );
}
