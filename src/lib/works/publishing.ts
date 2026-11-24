import { createHash } from "node:crypto";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { publishedSnapshots, settingDocuments, unitDocs, units, works } from "@/lib/db/schema";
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
}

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
  description: string;
  slug: string;
  publishedAt: string | null;
  updatedAt: string;
  showProvenance: boolean;
  totalChars: number;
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
): PublicWorkView {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    description: row.description ?? "",
    slug: row.publicSlug ?? row.id,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    showProvenance: (row.showProvenance ?? 1) !== 0,
    totalChars,
    snapshot,
  };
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
  return toPublicView(row, toSnapshotView(snapshotRow ?? null), await totalCharsFor(db, row.id));
}

/** 公開作品の一覧（新着順） */
export async function listPublicWorks(limit = 60): Promise<PublicWorkView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(works)
    .where(eq(works.visibility, "public"))
    .orderBy(desc(works.publishedAt))
    .limit(limit);
  const views: PublicWorkView[] = [];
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
  return views;
}

/** 公開作品の話一覧 */
export async function listPublicUnits(workId: string): Promise<PublicUnitView[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: units.id,
      parentId: units.parentId,
      kind: units.kind,
      title: units.title,
      sortKey: units.sortKey,
      charCount: sql<number>`COALESCE(${unitDocs.charCount}, 0)`,
    })
    .from(units)
    .leftJoin(unitDocs, eq(unitDocs.unitId, units.id))
    .where(eq(units.workId, workId))
    .orderBy(asc(units.sortKey));
  return rows.map((r) => ({ ...r, kind: r.kind as UnitKind }));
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
        ),
      )
      .limit(1)
  )[0];
  return row ?? null;
}
