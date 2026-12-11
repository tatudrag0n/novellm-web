import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import {
  pageViews,
  publishedSnapshots,
  settingDocuments,
  unitDocs,
  units,
  workImages,
  workLikes,
  works,
} from "@/lib/db/schema";
import { LAYOUT_DOC_SOURCE } from "@/lib/layout/repository";
import { DEFAULT_LAYOUT, parseLayoutJson, type WorkLayout } from "@/lib/layout/types";
import {
  PROVENANCE_POLICY_VERSION,
  getWorkProvenance,
  type ProvenanceTotals,
} from "./provenance";
import type { UnitKind, WorkRow } from "./types";
import { getWork } from "./store";

export interface PublishSettings {
  visibility: "private" | "public";
  slug?: string;
  description?: string;
  showProvenance?: boolean;
  genre?: string;
  tags?: string[];
  status?: "serializing" | "completed";
}

import { normalizeTags, parseTags } from "./tags";

export { WORK_GENRES } from "./tags";

export interface PublishedSnapshotView {
  contentHash: string;
  breakdown: ProvenanceTotals;
  policyVersion: string;
  publishedAt: string;
}

export interface PublicWorkView {
  id: string;
  title: string;
  author: string;
  authorId: string;
  description: string;
  slug: string;
  publishedAt: string | null;
  updatedAt: string;
  showProvenance: boolean;
  totalChars: number;
  genre: string;
  tags: string[];
  status: string;
  coverImageId: string | null;
  snapshot: PublishedSnapshotView | null;
}

export interface PublicUnitView {
  id: string;
  parentId: string | null;
  kind: UnitKind;
  title: string;
  sortKey: string;
  charCount: number;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,59}$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

function toSnapshotView(
  row: typeof publishedSnapshots.$inferSelect | null,
): PublishedSnapshotView | null {
  if (!row) return null;
  let breakdown: ProvenanceTotals;
  try {
    breakdown = JSON.parse(row.breakdown) as ProvenanceTotals;
  } catch {
    return null;
  }
  return {
    contentHash: row.contentHash,
    breakdown,
    policyVersion: row.policyVersion,
    publishedAt: row.publishedAt.toISOString(),
  };
}

/** 公開時点の証明スナップショットを作り直す（本文ハッシュ＋来歴の内訳を固定） */
export async function refreshPublishedSnapshot(db: AppDb, workId: string): Promise<void> {
  const unitRows = await db
    .select({ plainText: unitDocs.plainText })
    .from(units)
    .innerJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  const hash = createHash("sha256");
  for (const row of unitRows) hash.update(row.plainText);
  hash.update(workId);
  const provenance = await getWorkProvenance(db, workId);
  const now = new Date();
  const values = {
    workId,
    contentHash: hash.digest("hex"),
    breakdown: JSON.stringify(provenance.totals),
    policyVersion: PROVENANCE_POLICY_VERSION,
    publishedAt: now,
  };
  await db
    .insert(publishedSnapshots)
    .values(values)
    .onConflictDoUpdate({
      target: publishedSnapshots.workId,
      set: {
        contentHash: values.contentHash,
        breakdown: values.breakdown,
        policyVersion: values.policyVersion,
        publishedAt: now,
      },
    });
}

/** 公開設定を保存する。公開にすると証明スナップショットも更新される */
export async function updateWorkPublishing(
  userId: string,
  workId: string,
  settings: PublishSettings,
): Promise<WorkRow> {
  const db = await getDb();
  const current = await getWork(userId, workId);
  if (!current) throw new Error("作品が見つかりません");

  const patch: Partial<typeof works.$inferInsert> & { updatedAt: Date } = {
    updatedAt: new Date(),
  };
  if (settings.description !== undefined) {
    patch.description = settings.description.trim().slice(0, 2000);
  }
  if (settings.showProvenance !== undefined) {
    patch.showProvenance = settings.showProvenance ? 1 : 0;
  }
  if (settings.genre !== undefined) {
    patch.genre = settings.genre.trim().slice(0, 50);
  }
  if (settings.tags !== undefined) {
    patch.tags = JSON.stringify(normalizeTags(settings.tags));
  }
  if (settings.status !== undefined) {
    patch.status = settings.status;
  }

  let slug = current.publicSlug;
  if (settings.slug !== undefined) {
    const normalized = settings.slug.trim().toLowerCase();
    if (normalized !== "") {
      if (!isValidSlug(normalized)) {
        throw new Error("URLは半角英小文字・数字・ハイフンで3〜60文字にしてください");
      }
      slug = normalized;
    }
  }
  if (settings.visibility === "public") {
    if (!slug) slug = workId;
    const conflict = (
      await db
        .select({ id: works.id })
        .from(works)
        .where(and(eq(works.publicSlug, slug), ne(works.id, workId)))
        .limit(1)
    )[0];
    if (conflict) throw new Error("そのURLは既に使われています");
    patch.publicSlug = slug;
    patch.visibility = "public";
    patch.publishedAt = current.publishedAt ? new Date(current.publishedAt) : new Date();
  } else if (settings.visibility === "private") {
    patch.visibility = "private";
    if (slug) patch.publicSlug = slug;
  }

  await db.update(works).set(patch).where(eq(works.id, workId));
  if (patch.visibility === "public") {
    await refreshPublishedSnapshot(db, workId);
  }
  const updated = await getWork(userId, workId);
  if (!updated) throw new Error("作品が見つかりません");
  return updated;
}

async function totalCharsFor(db: AppDb, workId: string): Promise<number> {
  const row = (
    await db
      .select({
        total: sql<number>`COALESCE(SUM(${unitDocs.charCount}), 0)`,
      })
      .from(units)
      .leftJoin(unitDocs, eq(unitDocs.unitId, units.id))
      .where(eq(units.workId, workId))
  )[0];
  return row?.total ?? 0;
}

function toPublicView(
  row: typeof works.$inferSelect,
  snapshot: PublishedSnapshotView | null,
  totalChars: number,
  coverImageId: string | null = null,
): PublicWorkView {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    authorId: row.userId,
    description: row.description ?? "",
    slug: row.publicSlug ?? row.id,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    showProvenance: (row.showProvenance ?? 1) !== 0,
    totalChars,
    genre: row.genre ?? "",
    tags: parseTags(row.tags),
    status: row.status ?? "serializing",
    coverImageId,
    snapshot,
  };
}

/** 作品群の表紙画像 ID（最新の cover 1件）をまとめて引く */
async function coverIdsFor(
  db: Awaited<ReturnType<typeof getDb>>,
  workIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (workIds.length === 0) return map;
  const rows = await db
    .select({ workId: workImages.workId, id: workImages.id })
    .from(workImages)
    .where(and(eq(workImages.kind, "cover"), inArray(workImages.workId, workIds)))
    .orderBy(desc(workImages.createdAt));
  for (const row of rows) {
    if (!map.has(row.workId)) map.set(row.workId, row.id);
  }
  return map;
}

/** 公開中の作品を slug で引く（非公開・不存在は null） */
export async function getPublicWork(slug: string): Promise<PublicWorkView | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(works)
      .where(and(eq(works.publicSlug, slug), eq(works.visibility, "public")))
      .limit(1)
  )[0];
  if (!row) return null;
  const snapshotRow = (
    await db
      .select()
      .from(publishedSnapshots)
      .where(eq(publishedSnapshots.workId, row.id))
      .limit(1)
  )[0];
  return toPublicView(
    row,
    toSnapshotView(snapshotRow ?? null),
    await totalCharsFor(db, row.id),
    (await coverIdsFor(db, [row.id])).get(row.id) ?? null,
  );
}

export interface ListPublicWorksOptions {
  limit?: number;
  query?: string;
  genre?: string;
  tag?: string;
  status?: string;
  /** low = AI生成+AI編集の割合が半分未満の作品だけ / high = 半分以上の作品だけ */
  aiFilter?: "low" | "high";
  sort?: "new" | "updated" | "popular" | "liked";
}

/** 公開中の作品を ID で引く（通知リンクの解決用） */
export async function getPublicWorkById(workId: string): Promise<PublicWorkView | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(works)
      .where(and(eq(works.id, workId), eq(works.visibility, "public")))
      .limit(1)
  )[0];
  if (!row) return null;
  const snapshotRow = (
    await db
      .select()
      .from(publishedSnapshots)
      .where(eq(publishedSnapshots.workId, row.id))
      .limit(1)
  )[0];
  return toPublicView(
    row,
    toSnapshotView(snapshotRow ?? null),
    await totalCharsFor(db, row.id),
    (await coverIdsFor(db, [row.id])).get(row.id) ?? null,
  );
}

/** 公開作品の一覧。検索・絞り込み・並び替えに対応（小規模前提でアプリ側で処理） */
export async function listPublicWorks(
  limitOrOptions: number | ListPublicWorksOptions = 60,
): Promise<PublicWorkView[]> {
  const options: ListPublicWorksOptions =
    typeof limitOrOptions === "number" ? { limit: limitOrOptions } : limitOrOptions;
  const limit = options.limit ?? 60;
  const db = await getDb();
  const rows = await db
    .select()
    .from(works)
    .where(eq(works.visibility, "public"))
    .orderBy(desc(works.publishedAt))
    .limit(300);
  let views: PublicWorkView[] = [];
  for (const row of rows) {
    const snapshotRow = (
      await db
        .select()
        .from(publishedSnapshots)
        .where(eq(publishedSnapshots.workId, row.id))
        .limit(1)
    )[0];
    views.push(
      toPublicView(row, toSnapshotView(snapshotRow ?? null), await totalCharsFor(db, row.id)),
    );
  }
  const coverIds = await coverIdsFor(
    db,
    views.map((view) => view.id),
  );
  views = views.map((view) => ({ ...view, coverImageId: coverIds.get(view.id) ?? null }));
  const query = options.query?.trim().toLowerCase();
  if (query) {
    views = views.filter(
      (view) =>
        view.title.toLowerCase().includes(query) ||
        view.author.toLowerCase().includes(query) ||
        view.description.toLowerCase().includes(query) ||
        view.tags.some((tag) => tag.toLowerCase().includes(query)),
    );
  }
  if (options.genre) views = views.filter((view) => view.genre === options.genre);
  if (options.tag) views = views.filter((view) => view.tags.includes(options.tag!));
  if (options.status) views = views.filter((view) => view.status === options.status);
  if (options.aiFilter === "low" || options.aiFilter === "high") {
    views = views.filter((view) => {
      const breakdown = view.snapshot?.breakdown;
      if (!breakdown || breakdown.total === 0) return options.aiFilter === "low";
      return options.aiFilter === "low" ? breakdown.aiRate < 0.5 : breakdown.aiRate >= 0.5;
    });
  }
  const sort = options.sort ?? "new";
  if (sort === "updated") {
    views.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } else if (sort === "popular" || sort === "liked") {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const viewRows = await db
      .select({ workId: pageViews.workId, total: sql<number>`sum(${pageViews.count})` })
      .from(pageViews)
      .where(gte(pageViews.date, since))
      .groupBy(pageViews.workId);
    const viewMap = new Map(viewRows.map((row) => [row.workId, Number(row.total)]));
    const likeRows = await db
      .select({ workId: workLikes.workId, n: sql<number>`count(*)` })
      .from(workLikes)
      .groupBy(workLikes.workId);
    const likeMap = new Map(likeRows.map((row) => [row.workId, Number(row.n)]));
    const score = (view: PublicWorkView) =>
      sort === "popular"
        ? (viewMap.get(view.id) ?? 0) + (likeMap.get(view.id) ?? 0) * 5
        : (likeMap.get(view.id) ?? 0) * 100 + (viewMap.get(view.id) ?? 0);
    views.sort((a, b) => score(b) - score(a));
  }
  return views.slice(0, limit);
}

/** 公開作品の話一覧。予約投稿で未来日時の話は出さない */
export async function listPublicUnits(workId: string): Promise<PublicUnitView[]> {
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .select({
      id: units.id,
      parentId: units.parentId,
      kind: units.kind,
      title: units.title,
      sortKey: units.sortKey,
      publishAt: units.publishAt,
      charCount: sql<number>`COALESCE(${unitDocs.charCount}, 0)`,
    })
    .from(units)
    .leftJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  return rows
    .filter((row) => !row.publishAt || row.publishAt <= now)
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      kind: row.kind as UnitKind,
      title: row.title,
      sortKey: row.sortKey,
      charCount: row.charCount,
    }));
}

/** 公開作品の組版レイアウト（作者の設定をそのまま読書画面に使う） */
export async function getPublicWorkLayout(workId: string): Promise<WorkLayout> {
  const db = await getDb();
  const row = (
    await db
      .select({ body: settingDocuments.body })
      .from(settingDocuments)
      .where(
        and(eq(settingDocuments.workId, workId), eq(settingDocuments.sourceName, LAYOUT_DOC_SOURCE)),
      )
      .orderBy(desc(settingDocuments.updatedAt))
      .limit(1)
  )[0];
  return row ? parseLayoutJson(row.body) : { ...DEFAULT_LAYOUT };
}

/** 公開作品の本文（作品が公開中でない場合は null） */
export async function getPublicUnitDoc(
  workId: string,
  unitId: string,
): Promise<{ docJson: string; plainText: string; charCount: number } | null> {
  const db = await getDb();
  const row = (
    await db
      .select({
        docJson: unitDocs.docJson,
        plainText: unitDocs.plainText,
        charCount: unitDocs.charCount,
      })
      .from(unitDocs)
      .innerJoin(units, eq(unitDocs.unitId, units.id))
      .innerJoin(works, eq(units.workId, works.id))
      .where(
        and(
          eq(unitDocs.unitId, unitId),
          eq(units.workId, workId),
          eq(works.visibility, "public"),
          // 予約投稿: 公開時刻が未来の話は本文を出さない
          sql`(${units.publishAt} is null or ${units.publishAt} <= unixepoch())`,
        ),
      )
      .limit(1)
  )[0];
  return row ?? null;
}
