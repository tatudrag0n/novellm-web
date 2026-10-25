import { and, asc, eq } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { timelinePoints, works, worldTerms } from "@/lib/db/schema";
import type {
  TimelinePointInput,
  TimelinePointRow,
  WorldTermInput,
  WorldTermRow,
} from "./types";

export type {
  TimelinePointInput,
  TimelinePointRow,
  WorldTermInput,
  WorldTermRow,
} from "./types";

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

function toTerm(row: typeof worldTerms.$inferSelect): WorldTermRow {
  return {
    id: row.id,
    workId: row.workId,
    term: row.term,
    reading: row.reading,
    category: row.category,
    description: row.description,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTimeline(row: typeof timelinePoints.$inferSelect): TimelinePointRow {
  return {
    id: row.id,
    workId: row.workId,
    title: row.title,
    dateLabel: row.dateLabel,
    description: row.description,
    sortKey: row.sortKey,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listTerms(userId: string, workId: string): Promise<WorldTermRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  return listTermsForWork(workId);
}

/** 所有者確認済みの workId 用。呼び出し側で所有権を確認すること */
export async function listTermsForWork(workId: string): Promise<WorldTermRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(worldTerms)
    .where(eq(worldTerms.workId, workId))
    .orderBy(asc(worldTerms.term));
  return rows.map(toTerm);
}

export async function createTerm(
  userId: string,
  workId: string,
  input: WorldTermInput,
): Promise<WorldTermRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const [row] = await db
    .insert(worldTerms)
    .values({
      id: crypto.randomUUID(),
      workId,
      term: input.term.trim(),
      reading: input.reading?.trim() ?? "",
      category: input.category?.trim() ?? "",
      description: input.description?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
    })
    .returning();
  return toTerm(row);
}

export async function updateTerm(
  userId: string,
  termId: string,
  input: WorldTermInput,
): Promise<WorldTermRow> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: worldTerms.id })
      .from(worldTerms)
      .innerJoin(works, eq(worldTerms.workId, works.id))
      .where(and(eq(worldTerms.id, termId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("用語が見つかりません");
  const [row] = await db
    .update(worldTerms)
    .set({
      term: input.term.trim(),
      reading: input.reading?.trim() ?? "",
      category: input.category?.trim() ?? "",
      description: input.description?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
      updatedAt: new Date(),
    })
    .where(eq(worldTerms.id, termId))
    .returning();
  return toTerm(row);
}

export async function deleteTerm(userId: string, termId: string): Promise<void> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: worldTerms.id })
      .from(worldTerms)
      .innerJoin(works, eq(worldTerms.workId, works.id))
      .where(and(eq(worldTerms.id, termId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("用語が見つかりません");
  await db.delete(worldTerms).where(eq(worldTerms.id, termId));
}

export async function listTimeline(
  userId: string,
  workId: string,
): Promise<TimelinePointRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  return listTimelineForWork(workId);
}

/** 所有者確認済みの workId 用。呼び出し側で所有権を確認すること */
export async function listTimelineForWork(workId: string): Promise<TimelinePointRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(timelinePoints)
    .where(eq(timelinePoints.workId, workId))
    .orderBy(asc(timelinePoints.sortKey));
  return rows.map(toTimeline);
}

export async function createTimelinePoint(
  userId: string,
  workId: string,
  input: TimelinePointInput,
): Promise<TimelinePointRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const siblings = await db
    .select({ sortKey: timelinePoints.sortKey })
    .from(timelinePoints)
    .where(eq(timelinePoints.workId, workId));
  const max = siblings.reduce((m, s) => Math.max(m, parseInt(s.sortKey, 10) || 0), 0);
  const [row] = await db
    .insert(timelinePoints)
    .values({
      id: crypto.randomUUID(),
      workId,
      title: input.title.trim(),
      dateLabel: input.dateLabel?.trim() ?? "",
      description: input.description?.trim() ?? "",
      sortKey: String(max + 10),
    })
    .returning();
  return toTimeline(row);
}

export async function updateTimelinePoint(
  userId: string,
  pointId: string,
  input: TimelinePointInput,
): Promise<TimelinePointRow> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: timelinePoints.id })
      .from(timelinePoints)
      .innerJoin(works, eq(timelinePoints.workId, works.id))
      .where(and(eq(timelinePoints.id, pointId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("時系列が見つかりません");
  const [row] = await db
    .update(timelinePoints)
    .set({
      title: input.title.trim(),
      dateLabel: input.dateLabel?.trim() ?? "",
      description: input.description?.trim() ?? "",
      updatedAt: new Date(),
    })
    .where(eq(timelinePoints.id, pointId))
    .returning();
  return toTimeline(row);
}

export async function deleteTimelinePoint(userId: string, pointId: string): Promise<void> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: timelinePoints.id })
      .from(timelinePoints)
      .innerJoin(works, eq(timelinePoints.workId, works.id))
      .where(and(eq(timelinePoints.id, pointId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("時系列が見つかりません");
  await db.delete(timelinePoints).where(eq(timelinePoints.id, pointId));
}
