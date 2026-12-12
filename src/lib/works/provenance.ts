import { eq, inArray } from "drizzle-orm";
import type { AppDb } from "@/lib/db";
import { docProvenance, unitDocs, units } from "@/lib/db/schema";
import {
  classifyParagraphs,
  mergeTotals,
  splitParagraphs,
  summarizeSegments,
  type ParaSegment,
  type ProvenanceTotals,
} from "./provenance-core";
import type { RevisionReason } from "./types";

export type { ParaSegment, ProvenanceTotals } from "./provenance-core";
export {
  mergeTotals,
  summarizeSegments,
  PROVENANCE_POLICY_VERSION,
} from "./provenance-core";

export interface ProvenanceHints {
  ai?: string[];
  paste?: string[];
}

function parseSegments(json: string | null | undefined): ParaSegment[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is ParaSegment =>
        typeof s === "object" &&
        s !== null &&
        typeof (s as ParaSegment).h === "string" &&
        typeof (s as ParaSegment).c === "number" &&
        ["human", "ai", "ai_edited", "paste", "unknown"].includes((s as ParaSegment).s),
    );
  } catch {
    return [];
  }
}

export async function loadProvenanceSegments(
  db: AppDb,
  unitId: string,
): Promise<ParaSegment[]> {
  const row = (
    await db
      .select({ segments: docProvenance.segments })
      .from(docProvenance)
      .where(eq(docProvenance.unitId, unitId))
      .limit(1)
  )[0];
  return parseSegments(row?.segments);
}

/**
 * 保存直前の本文と来歴から、新しい来歴を計算して upsert クエリを返す。
 * saveDoc のバッチに混ぜて使う（計算自体は読み取りのみ）。
 */
export async function buildProvenanceUpsert(
  db: AppDb,
  unitId: string,
  newPlainText: string,
  reason: RevisionReason,
  hints?: ProvenanceHints,
) {
  const [oldDoc, oldSegments] = await Promise.all([
    db
      .select({ plainText: unitDocs.plainText })
      .from(unitDocs)
      .where(eq(unitDocs.unitId, unitId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    loadProvenanceSegments(db, unitId),
  ]);
  const oldTexts = oldDoc ? splitParagraphs(oldDoc.plainText) : [];
  const segments = classifyParagraphs(oldSegments, splitParagraphs(newPlainText), {
    reason,
    aiHashes: new Set(hints?.ai ?? []),
    pasteHashes: new Set(hints?.paste ?? []),
    oldTexts,
  });
  const now = new Date();
  return db
    .insert(docProvenance)
    .values({ unitId, segments: JSON.stringify(segments), updatedAt: now })
    .onConflictDoUpdate({
      target: docProvenance.unitId,
      set: { segments: JSON.stringify(segments), updatedAt: now },
    });
}

export interface UnitProvenance {
  unitId: string;
  totals: ProvenanceTotals;
  segments: ParaSegment[];
}

export interface WorkProvenance {
  workId: string;
  totals: ProvenanceTotals;
  units: UnitProvenance[];
}

/**
 * 作品内の話の来歴を集計する（所有者確認は呼び出し側で行う）。
 * onlyUnitIds を渡すとその話だけに絞る（公開証明では公開中の話だけを対象にする）。
 */
export async function getWorkProvenance(
  db: AppDb,
  workId: string,
  onlyUnitIds?: string[],
): Promise<WorkProvenance> {
  const unitRows = await db
    .select({ id: units.id })
    .from(units)
    .where(eq(units.workId, workId));
  const allowed = onlyUnitIds ? new Set(onlyUnitIds) : null;
  const unitIds = unitRows.map((u) => u.id).filter((id) => !allowed || allowed.has(id));
  const provRows =
    unitIds.length > 0
      ? await db
          .select({ unitId: docProvenance.unitId, segments: docProvenance.segments })
          .from(docProvenance)
          .where(inArray(docProvenance.unitId, unitIds))
      : [];
  const byUnit = new Map(provRows.map((r) => [r.unitId, parseSegments(r.segments)]));
  const perUnit: UnitProvenance[] = unitIds.map((unitId) => {
    const segments = byUnit.get(unitId) ?? [];
    return { unitId, totals: summarizeSegments(segments), segments };
  });
  return {
    workId,
    totals: mergeTotals(perUnit.map((u) => u.totals)),
    units: perUnit,
  };
}
