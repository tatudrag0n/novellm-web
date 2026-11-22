/**
 * AI チャットの操作前バックアップ。
 *
 * AI が削除・上書きなどの破壊的な操作を行う前に、作品全体のスナップショットを
 * `ai_action_backups` テーブルへ自動保存する。復元は既存の作品バックアップ形式
 * (BackupFile) をそのまま使い、`importBackup(..., { mode: "overwrite" })` で行う。
 *
 * 画像は BackupFile に含まれないため、削除対象の画像だけをストレージ上の
 * 退避キー (`ai-backup/<backupId>/<imageId>`) へ複製し、メタデータを
 * `images_json` 列に保持する。復元時に、消えている画像行と実体を戻す。
 *
 * 保持上限は作品ごとに MAX_BACKUPS_PER_WORK 件。古いものから自動で消す
 * (退避した画像実体も一緒に消す)。
 */
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { aiActionBackups, workImages, works } from "@/lib/db/schema";
import { deleteImage, putImage, readImage } from "@/lib/images/storage";
import {
  exportWorkBackup,
  importBackup,
  summarizeBackup,
  type BackupFile,
} from "@/lib/works/backup";

export const MAX_BACKUPS_PER_WORK = 20;

export type AiBackupReason = "auto" | "manual" | "pre-restore";

export interface AiBackupImageMeta {
  id: string;
  workId: string;
  characterId: string | null;
  kind: "cover" | "character";
  /** 元の保存キー。復元時はここへ書き戻す */
  storageKey: string;
  /** 退避先キー */
  backupKey: string;
  mimeType: string;
  prompt: string;
  createdAt: string;
}

export interface AiBackupSummary {
  works: number;
  units: number;
  characters: number;
  worldTerms: number;
  timelinePoints: number;
  expressions: number;
  settingDocuments: number;
}

export interface AiBackupRow {
  id: string;
  workId: string | null;
  label: string;
  reason: AiBackupReason;
  summary: AiBackupSummary;
  imageCount: number;
  createdAt: string;
}

type StoredRow = typeof aiActionBackups.$inferSelect;

function parseImages(imagesJson: string): AiBackupImageMeta[] {
  try {
    const parsed = JSON.parse(imagesJson) as unknown;
    return Array.isArray(parsed) ? (parsed as AiBackupImageMeta[]) : [];
  } catch {
    return [];
  }
}

function toRow(row: StoredRow): AiBackupRow {
  const summary: AiBackupSummary = {
    works: 0,
    units: 0,
    characters: 0,
    worldTerms: 0,
    timelinePoints: 0,
    expressions: 0,
    settingDocuments: 0,
  };
  try {
    const file = JSON.parse(row.payload) as BackupFile;
    const s = summarizeBackup(file);
    summary.works = s.works;
    summary.units = s.units;
    summary.characters = s.characters;
    summary.worldTerms = s.worldTerms;
    summary.timelinePoints = s.timelinePoints;
    summary.expressions = s.expressions;
    summary.settingDocuments = s.settingDocuments;
  } catch {
    // 壊れた payload は件数 0 として扱う(一覧表示を止めない)
  }
  return {
    id: row.id,
    workId: row.workId,
    label: row.label,
    reason: (["auto", "manual", "pre-restore"].includes(row.reason)
      ? row.reason
      : "auto") as AiBackupReason,
    summary,
    imageCount: parseImages(row.imagesJson).length,
    createdAt: row.createdAt.toISOString(),
  };
}

/** 保持上限を超えた分を古い順に返す(純粋関数・テスト対象) */
export function selectBackupsToPrune<T extends { createdAt: string }>(
  rows: readonly T[],
  keep: number = MAX_BACKUPS_PER_WORK,
): T[] {
  if (rows.length <= keep) return [];
  const sorted = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return sorted.slice(0, rows.length - keep);
}

function backupStorageKey(backupId: string, imageId: string): string {
  return `ai-backup/${backupId}/${imageId}`;
}

/**
 * 作品のスナップショットを保存する。
 * `archiveImageIds` に渡した画像は実体も退避する(画像削除の直前に使う)。
 */
export async function createAiBackup(
  userId: string,
  workId: string,
  input: { label: string; reason: AiBackupReason; archiveImageIds?: string[] },
): Promise<AiBackupRow> {
  // 所有権チェックは exportWorkBackup が行う(他人の作品なら例外)
  const file = await exportWorkBackup(workId, userId);
  const db = await getDb();
  const backupId = crypto.randomUUID();

  const images: AiBackupImageMeta[] = [];
  for (const imageId of input.archiveImageIds ?? []) {
    const row = (
      await db
        .select()
        .from(workImages)
        .where(and(eq(workImages.id, imageId), eq(workImages.workId, workId)))
        .limit(1)
    )[0];
    if (!row) continue;
    const bytes = await readImage(row.storageKey);
    if (!bytes) continue;
    const backupKey = backupStorageKey(backupId, row.id);
    await putImage(backupKey, bytes, row.mimeType);
    images.push({
      id: row.id,
      workId: row.workId,
      characterId: row.characterId,
      kind: row.kind,
      storageKey: row.storageKey,
      backupKey,
      mimeType: row.mimeType,
      prompt: row.prompt,
      createdAt: row.createdAt.toISOString(),
    });
  }

  const [inserted] = await db
    .insert(aiActionBackups)
    .values({
      id: backupId,
      userId,
      workId,
      label: input.label.slice(0, 200),
      reason: input.reason,
      payload: JSON.stringify(file),
      imagesJson: JSON.stringify(images),
    })
    .returning();
  await pruneAiBackups(userId, workId);
  return toRow(inserted);
}

/** 作品ごとの保持上限を超えた古いバックアップを消す */
export async function pruneAiBackups(userId: string, workId: string): Promise<void> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(aiActionBackups)
    .where(and(eq(aiActionBackups.userId, userId), eq(aiActionBackups.workId, workId)))
    .orderBy(desc(aiActionBackups.createdAt));
  const stale = selectBackupsToPrune(
    rows.map((row) => ({ id: row.id, createdAt: row.createdAt.toISOString(), imagesJson: row.imagesJson })),
  );
  for (const item of stale) {
    for (const image of parseImages(item.imagesJson)) {
      await deleteImage(image.backupKey).catch(() => undefined);
    }
    await db.delete(aiActionBackups).where(eq(aiActionBackups.id, item.id));
  }
}

/** ユーザーのバックアップ一覧(新しい順)。workId を渡すとその作品だけに絞る */
export async function listAiBackups(userId: string, workId?: string): Promise<AiBackupRow[]> {
  const db = await getDb();
  const where = workId
    ? and(eq(aiActionBackups.userId, userId), eq(aiActionBackups.workId, workId))
    : eq(aiActionBackups.userId, userId);
  const rows = await db
    .select()
    .from(aiActionBackups)
    .where(where)
    .orderBy(desc(aiActionBackups.createdAt))
    .limit(100);
  return rows.map(toRow);
}

async function loadOwnedBackup(userId: string, backupId: string): Promise<StoredRow> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(aiActionBackups)
      .where(and(eq(aiActionBackups.id, backupId), eq(aiActionBackups.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("バックアップが見つかりません");
  return row;
}

export interface RestoreAiBackupResult {
  /** 復元先の作品 ID(作品が削除されていた場合は新規採番された ID) */
  workId: string | null;
  imported: number;
  failed: string[];
  restoredImages: number;
  /** 復元直前に取った安全用バックアップ(復元自体を取り消せる) */
  safetyBackupId: string | null;
}

/**
 * バックアップから復元する。
 * - 作品がまだ存在すれば中身を上書き復元する(単位 ID は採番し直される。既存の復元と同じ仕様)
 * - 作品が削除済みなら新しい作品として復元する
 * - 復元の前に現在の状態もバックアップするので、復元自体も取り消せる
 * - 退避していた画像は、行が消えていれば実体ごと戻す
 */
export async function restoreAiBackup(
  userId: string,
  backupId: string,
): Promise<RestoreAiBackupResult> {
  const stored = await loadOwnedBackup(userId, backupId);
  const payload = JSON.parse(stored.payload) as BackupFile;
  const db = await getDb();

  const bundleWorkId = payload.works[0]?.work.id ?? "";
  const existedBefore = bundleWorkId
    ? (
        await db
          .select({ id: works.id })
          .from(works)
          .where(and(eq(works.id, bundleWorkId), eq(works.userId, userId)))
          .limit(1)
      )[0]
    : undefined;

  // 復元前の状態を残す(対象作品がまだ存在する場合のみ)
  let safetyBackupId: string | null = null;
  if (existedBefore && stored.workId) {
    try {
      const safety = await createAiBackup(userId, stored.workId, {
        label: `復元の前に自動保存 (${stored.label})`,
        reason: "pre-restore",
      });
      safetyBackupId = safety.id;
    } catch {
      safetyBackupId = null;
    }
  }

  const result = await importBackup(payload, userId, { mode: "overwrite" });

  // 復元先の作品 ID を特定する
  let restoredWorkId: string | null = null;
  if (result.imported > 0) {
    if (existedBefore) {
      restoredWorkId = existedBefore.id;
    } else {
      // 新規作成された場合は、同タイトルの最新作品を探す
      const title = payload.works[0]?.work.title ?? "";
      const candidates = await db
        .select({ id: works.id })
        .from(works)
        .where(and(eq(works.userId, userId), eq(works.title, title)))
        .orderBy(desc(works.updatedAt))
        .limit(1);
      restoredWorkId = candidates[0]?.id ?? null;
    }
  }

  let restoredImages = 0;
  if (restoredWorkId) {
    for (const image of parseImages(stored.imagesJson)) {
      const exists = (
        await db
          .select({ id: workImages.id })
          .from(workImages)
          .where(eq(workImages.id, image.id))
          .limit(1)
      )[0];
      if (exists) continue;
      const bytes = await readImage(image.backupKey);
      if (!bytes) continue;
      await putImage(image.storageKey, bytes, image.mimeType);
      await db.insert(workImages).values({
        id: image.id,
        workId: restoredWorkId,
        // 人物は復元で採番し直されるため、紐付けは落とす(画像自体は作品に戻る)
        characterId: null,
        kind: image.kind,
        storageKey: image.storageKey,
        mimeType: image.mimeType,
        prompt: image.prompt,
        createdAt: new Date(image.createdAt),
      });
      restoredImages += 1;
    }
  }

  return {
    workId: restoredWorkId,
    imported: result.imported,
    failed: result.failed,
    restoredImages,
    safetyBackupId,
  };
}
