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
  workRatings,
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
  lengthType?: "long" | "short";
  tags?: string[];
  status?: "serializing" | "completed";
}

import { normalizeGenre, normalizeTags, parseTags, type WorkLengthType } from "./tags";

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
  lengthType: WorkLengthType;
  tags: string[];
  status: string;
  coverImageId: string | null;
  snapshot: PublishedSnapshotView | null;
  /** 5段階評価の平均（小数1桁に丸める前の値）。評価が無ければ null */
  ratingAverage: number | null;
  ratingCount: number;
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

export interface UnitVisibilityRow {
  id: string;
  parentId: string | null;
  visibility: string;
  publishAt: Date | null;
}

/**
 * 公開側に出てよい話の ID 集合。
 * 本人が public で、祖先の巻・章も public で、予約投稿の時刻が来ている話だけ。
 * （作品自体の公開状態は呼び出し側で確認する）
 */
export function publiclyVisibleUnitIds(
  rows: UnitVisibilityRow[],
  now = new Date(),
): Set<string> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const visible = new Set<string>();
  for (const row of rows) {
    let current: UnitVisibilityRow | undefined = row;
    const seen = new Set<string>();
    let ok = true;
    while (current) {
      if (seen.has(current.id)) {
        ok = false;
        break;
      }
      seen.add(current.id);
      if (current.visibility !== "public") {
        ok = false;
        break;
      }
      if (current.publishAt && current.publishAt > now) {
        ok = false;
        break;
      }
      current = current.parentId ? byId.get(current.parentId) : undefined;
      // 親が同作品内に見つからない場合はルート扱い（壊れた参照で全滅させない）
      if (current === undefined) break;
    }
    if (ok) visible.add(row.id);
  }
  return visible;
}

async function loadUnitVisibilityRows(
  db: AppDb,
  workId: string,
): Promise<UnitVisibilityRow[]> {
  return db
    .select({
      id: units.id,
      parentId: units.parentId,
      visibility: units.visibility,
      publishAt: units.publishAt,
    })
    .from(units)
    .where(eq(units.workId, workId));
}

/** その話が公開側に出てよい状態か（作品の公開状態は別途確認すること） */
export async function isUnitPubliclyVisible(
  workId: string,
  unitId: string,
  db?: AppDb,
): Promise<boolean> {
  const database = db ?? (await getDb());
  const rows = await loadUnitVisibilityRows(database, workId);
  return publiclyVisibleUnitIds(rows).has(unitId);
}

/**
 * 公開時点の証明スナップショットを作り直す（本文ハッシュ＋来歴の内訳を固定）。
 * 対象は公開側に出ている話だけ。非公開・予約中の話の本文はハッシュにも内訳にも入れない。
 */
export async function refreshPublishedSnapshot(db: AppDb, workId: string): Promise<void> {
  const visibleIds = publiclyVisibleUnitIds(await loadUnitVisibilityRows(db, workId));
  const unitRows = await db
    .select({ id: units.id, plainText: unitDocs.plainText })
    .from(units)
    .innerJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  const hash = createHash("sha256");
  for (const row of unitRows) {
    if (visibleIds.has(row.id)) hash.update(row.plainText);
  }
  hash.update(workId);
  const provenance = await getWorkProvenance(db, workId, [...visibleIds]);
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
    patch.genre = normalizeGenre(settings.genre);
  }
  if (settings.lengthType !== undefined) {
    if (settings.lengthType !== "long" && settings.lengthType !== "short") {
      throw new Error("形式は長編か短編で指定してください");
    }
    patch.lengthType = settings.lengthType;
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
    if (!current.publishedAt) {
      // 初めて作品を公開するときは、既存の話も公開に揃える
      // （従来の「作品を公開すれば全部読める」挙動を初回だけ維持する。
      //   以後に書く話は非公開が既定で、一話ずつ公開する）
      // ただし既に公開状態の話がある作品では揃えない。カクヨム取り込みのように
      // 話ごとの公開状態が明示されている場合、非公開の下書きまで
      // 一斉公開してしまう事故を防ぐため。
      const publicUnit = (
        await db
          .select({ id: units.id })
          .from(units)
          .where(
            and(
              eq(units.workId, workId),
              eq(units.visibility, "public"),
              inArray(units.kind, ["episode", "scene"]),
            ),
          )
          .limit(1)
      )[0];
      if (!publicUnit) {
        const now = new Date();
        await db
          .update(units)
          .set({ visibility: "public", publishedAt: now, updatedAt: now })
          .where(and(eq(units.workId, workId), eq(units.visibility, "private")));
      }
    }
    await refreshPublishedSnapshot(db, workId);
  }
  const updated = await getWork(userId, workId);
  if (!updated) throw new Error("作品が見つかりません");
  return updated;
}

/** 公開側に出ている話だけの総文字数（非公開の話の分量は漏らさない） */
async function totalCharsFor(db: AppDb, workId: string): Promise<number> {
  const visibleIds = publiclyVisibleUnitIds(await loadUnitVisibilityRows(db, workId));
  if (visibleIds.size === 0) return 0;
  const rows = await db
    .select({
      id: units.id,
      charCount: sql<number>`COALESCE(${unitDocs.charCount}, 0)`,
    })
    .from(units)
    .leftJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId));
  return rows
    .filter((row) => visibleIds.has(row.id))
    .reduce((sum, row) => sum + Number(row.charCount), 0);
}

/** 作品群の評価集計（平均と件数）をまとめて引く */
async function ratingsFor(
  db: AppDb,
  workIds: string[],
): Promise<Map<string, { average: number; count: number }>> {
  const map = new Map<string, { average: number; count: number }>();
  if (workIds.length === 0) return map;
  const rows = await db
    .select({
      workId: workRatings.workId,
      average: sql<number>`avg(${workRatings.score})`,
      n: sql<number>`count(*)`,
    })
    .from(workRatings)
    .where(inArray(workRatings.workId, workIds))
    .groupBy(workRatings.workId);
  for (const row of rows) {
    map.set(row.workId, { average: Number(row.average), count: Number(row.n) });
  }
  return map;
}

function withRating(
  view: PublicWorkView,
  ratings: Map<string, { average: number; count: number }>,
): PublicWorkView {
  const rating = ratings.get(view.id);
  return {
    ...view,
    ratingAverage: rating ? rating.average : null,
    ratingCount: rating ? rating.count : 0,
  };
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
    lengthType: row.lengthType === "short" ? "short" : "long",
    tags: parseTags(row.tags),
    status: row.status ?? "serializing",
    coverImageId,
    snapshot,
    ratingAverage: null,
    ratingCount: 0,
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
  return withRating(
    toPublicView(
      row,
      toSnapshotView(snapshotRow ?? null),
      await totalCharsFor(db, row.id),
      (await coverIdsFor(db, [row.id])).get(row.id) ?? null,
    ),
    await ratingsFor(db, [row.id]),
  );
}

export interface ListPublicWorksOptions {
  limit?: number;
  query?: string;
  genre?: string;
  lengthType?: WorkLengthType;
  tag?: string;
  status?: string;
  /** low = AI生成+AI編集の割合が半分未満の作品だけ / high = 半分以上の作品だけ */
  aiFilter?: "low" | "high";
  sort?: "new" | "updated" | "popular" | "liked" | "rated";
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
  return withRating(
    toPublicView(
      row,
      toSnapshotView(snapshotRow ?? null),
      await totalCharsFor(db, row.id),
      (await coverIdsFor(db, [row.id])).get(row.id) ?? null,
    ),
    await ratingsFor(db, [row.id]),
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
  const ratings = await ratingsFor(
    db,
    views.map((view) => view.id),
  );
  views = views.map((view) =>
    withRating({ ...view, coverImageId: coverIds.get(view.id) ?? null }, ratings),
  );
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
  if (options.lengthType) views = views.filter((view) => view.lengthType === options.lengthType);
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
  } else if (sort === "rated") {
    // 評価平均の高い順。同点は評価件数の多い順、評価なしは末尾
    views.sort((a, b) => {
      const avgA = a.ratingAverage ?? -1;
      const avgB = b.ratingAverage ?? -1;
      if (avgB !== avgA) return avgB - avgA;
      return b.ratingCount - a.ratingCount;
    });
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

/**
 * 公開作品の話一覧。
 * 話ごとに公開設定があり、非公開・予約投稿で未来日時の話は出さない。
 * 巻・章は、公開中の子孫を持つ場合に目次の見出しとして出す。
 */
export async function listPublicUnits(workId: string): Promise<PublicUnitView[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: units.id,
      parentId: units.parentId,
      kind: units.kind,
      title: units.title,
      sortKey: units.sortKey,
      visibility: units.visibility,
      publishAt: units.publishAt,
      charCount: sql<number>`COALESCE(${unitDocs.charCount}, 0)`,
    })
    .from(units)
    .leftJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  const visibleIds = publiclyVisibleUnitIds(rows);
  // 公開中の話を持つ巻・章は見出しとして残す
  const byId = new Map(rows.map((row) => [row.id, row]));
  const containerIds = new Set<string>();
  for (const row of rows) {
    if (!visibleIds.has(row.id)) continue;
    let cursor = row.parentId;
    const seen = new Set<string>();
    while (cursor && byId.has(cursor) && !seen.has(cursor)) {
      seen.add(cursor);
      containerIds.add(cursor);
      cursor = byId.get(cursor)!.parentId;
    }
  }
  return rows
    .filter((row) => visibleIds.has(row.id) || containerIds.has(row.id))
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      kind: row.kind as UnitKind,
      title: row.title,
      sortKey: row.sortKey,
      charCount: visibleIds.has(row.id) ? row.charCount : 0,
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

/**
 * 公開作品の本文。
 * 作品が公開中で、かつその話自体も公開中（祖先含む・予約時刻到達済み）でなければ null。
 */
export async function getPublicUnitDoc(
  workId: string,
  unitId: string,
): Promise<{ docJson: string; plainText: string; charCount: number } | null> {
  const db = await getDb();
  const work = (
    await db
      .select({ visibility: works.visibility })
      .from(works)
      .where(eq(works.id, workId))
      .limit(1)
  )[0];
  if (!work || work.visibility !== "public") return null;
  if (!(await isUnitPubliclyVisible(workId, unitId, db))) return null;
  const row = (
    await db
      .select({
        docJson: unitDocs.docJson,
        plainText: unitDocs.plainText,
        charCount: unitDocs.charCount,
      })
      .from(unitDocs)
      .innerJoin(units, eq(unitDocs.unitId, units.id))
      .where(and(eq(unitDocs.unitId, unitId), eq(units.workId, workId)))
      .limit(1)
  )[0];
  return row ?? null;
}
