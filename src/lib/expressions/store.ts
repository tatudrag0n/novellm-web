import { and, desc, eq, gte, like, or, sql } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { expressionUsage, expressions, units, works } from "@/lib/db/schema";
import type {
  ExpressionDetail,
  ExpressionInput,
  ExpressionRow,
  ExpressionType,
  ExpressionUsageRow,
} from "./types";

export type {
  ExpressionDetail,
  ExpressionInput,
  ExpressionRow,
  ExpressionType,
  ExpressionUsageRow,
} from "./types";

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const usageCountSql = sql<number>`(SELECT count(*) FROM expression_usage eu WHERE eu.expression_id = expressions.id)`;

function toRow(row: typeof expressions.$inferSelect, usageCount: number): ExpressionRow {
  return {
    id: row.id,
    workId: row.workId,
    text: row.text,
    type: row.type as ExpressionType,
    intensity: row.intensity,
    emotionTags: parseStringArray(row.emotionTags),
    sceneTags: parseStringArray(row.sceneTags),
    usageConditions: row.usageConditions,
    avoidConditions: row.avoidConditions,
    targetCharIds: parseStringArray(row.targetCharIds),
    sourceMemo: row.sourceMemo,
    isFixed: row.isFixed === 1,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    usageCount,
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

async function assertExpressionOwned(
  db: AppDb,
  userId: string,
  expressionId: string,
): Promise<{ workId: string }> {
  const row = (
    await db
      .select({ workId: expressions.workId })
      .from(expressions)
      .innerJoin(works, eq(expressions.workId, works.id))
      .where(and(eq(expressions.id, expressionId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("表現が見つかりません");
  return { workId: row.workId };
}

export interface ExpressionFilter {
  q?: string;
  type?: ExpressionType;
  intensityMin?: number;
}

export async function listExpressions(
  userId: string,
  workId: string,
  filter: ExpressionFilter = {},
): Promise<ExpressionRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const conds = [eq(expressions.workId, workId)];
  const q = filter.q?.trim() ?? "";
  if (q !== "") {
    const likeQuery = `%${q}%`;
    const search = or(
      like(expressions.text, likeQuery),
      like(expressions.sourceMemo, likeQuery),
      like(expressions.emotionTags, likeQuery),
      like(expressions.sceneTags, likeQuery),
    );
    if (search) conds.push(search);
  }
  if (filter.type) conds.push(eq(expressions.type, filter.type));
  if (typeof filter.intensityMin === "number") {
    conds.push(gte(expressions.intensity, filter.intensityMin));
  }
  const rows = await db
    .select({ row: expressions, usageCount: usageCountSql })
    .from(expressions)
    .where(and(...conds))
    .orderBy(desc(expressions.updatedAt))
    .limit(500);
  return rows.map((r) => toRow(r.row, Number(r.usageCount)));
}

/** 所有者確認済みの workId 用(絞り込みなし) */
export async function listExpressionsForWork(workId: string): Promise<ExpressionRow[]> {
  const db = await getDb();
  const rows = await db
    .select({ row: expressions, usageCount: usageCountSql })
    .from(expressions)
    .where(eq(expressions.workId, workId))
    .orderBy(desc(expressions.updatedAt))
    .limit(500);
  return rows.map((r) => toRow(r.row, Number(r.usageCount)));
}

export async function getExpression(
  userId: string,
  expressionId: string,
): Promise<ExpressionDetail | null> {
  const db = await getDb();
  const found = (
    await db
      .select({ row: expressions, usageCount: usageCountSql })
      .from(expressions)
      .innerJoin(works, eq(expressions.workId, works.id))
      .where(and(eq(expressions.id, expressionId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!found) return null;
  const usageRows = await db
    .select({
      id: expressionUsage.id,
      unitId: expressionUsage.unitId,
      unitTitle: units.title,
      occurredAt: expressionUsage.occurredAt,
      note: expressionUsage.note,
    })
    .from(expressionUsage)
    .innerJoin(units, eq(expressionUsage.unitId, units.id))
    .where(eq(expressionUsage.expressionId, expressionId))
    .orderBy(desc(expressionUsage.occurredAt));
  const usage: ExpressionUsageRow[] = usageRows.map((u) => ({
    id: u.id,
    unitId: u.unitId,
    unitTitle: u.unitTitle,
    occurredAt: u.occurredAt.toISOString(),
    note: u.note,
  }));
  return { expression: toRow(found.row, Number(found.usageCount)), usage };
}

export async function createExpression(
  userId: string,
  workId: string,
  input: ExpressionInput,
): Promise<ExpressionRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  const [row] = await db
    .insert(expressions)
    .values({
      id: crypto.randomUUID(),
      workId,
      text: input.text.trim(),
      type: input.type,
      intensity: input.intensity ?? 3,
      emotionTags: JSON.stringify(input.emotionTags ?? []),
      sceneTags: JSON.stringify(input.sceneTags ?? []),
      usageConditions: input.usageConditions?.trim() ?? "",
      avoidConditions: input.avoidConditions?.trim() ?? "",
      sourceMemo: input.sourceMemo?.trim() ?? "",
      isFixed: input.isFixed ? 1 : 0,
    })
    .returning();
  return toRow(row, 0);
}

export async function updateExpression(
  userId: string,
  expressionId: string,
  input: ExpressionInput,
): Promise<ExpressionRow> {
  const db = await getDb();
  await assertExpressionOwned(db, userId, expressionId);
  const [row] = await db
    .update(expressions)
    .set({
      text: input.text.trim(),
      type: input.type,
      intensity: input.intensity ?? 3,
      emotionTags: JSON.stringify(input.emotionTags ?? []),
      sceneTags: JSON.stringify(input.sceneTags ?? []),
      usageConditions: input.usageConditions?.trim() ?? "",
      avoidConditions: input.avoidConditions?.trim() ?? "",
      sourceMemo: input.sourceMemo?.trim() ?? "",
      isFixed: input.isFixed ? 1 : 0,
      updatedAt: new Date(),
    })
    .where(eq(expressions.id, expressionId))
    .returning();
  const usageCount = (
    await db
      .select({ count: sql<number>`count(*)` })
      .from(expressionUsage)
      .where(eq(expressionUsage.expressionId, expressionId))
  )[0];
  return toRow(row, Number(usageCount?.count ?? 0));
}

export async function deleteExpression(userId: string, expressionId: string): Promise<void> {
  const db = await getDb();
  await assertExpressionOwned(db, userId, expressionId);
  await db.delete(expressions).where(eq(expressions.id, expressionId));
}

export async function recordUsage(
  userId: string,
  expressionId: string,
  unitId: string,
  note: string,
): Promise<void> {
  const db = await getDb();
  const { workId } = await assertExpressionOwned(db, userId, expressionId);
  const unit = (
    await db
      .select({ workId: units.workId })
      .from(units)
      .innerJoin(works, eq(units.workId, works.id))
      .where(and(eq(units.id, unitId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!unit || unit.workId !== workId) {
    throw new Error("同じ作品の話を指定してください");
  }
  await db.insert(expressionUsage).values({
    id: crypto.randomUUID(),
    expressionId,
    unitId,
    note: note.trim(),
  });
}
