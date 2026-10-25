import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { aiFindings } from "@/lib/db/schema";

export type FindingStatus = "pending" | "accepted" | "rejected";

export interface AiFindingRow {
  id: string;
  mode: string;
  kind: string;
  quoteText: string;
  reason: string;
  suggestion: string | null;
  uncertainty: number;
  status: FindingStatus;
  createdAt: string;
}

export interface NormalizedFinding {
  kind: string;
  quote: string;
  reason: string;
  suggestion: string | null;
  uncertainty: number;
}

function toRow(row: typeof aiFindings.$inferSelect): AiFindingRow {
  return {
    id: row.id,
    mode: row.mode,
    kind: row.kind,
    quoteText: row.quoteText,
    reason: row.reason,
    suggestion: row.suggestion,
    uncertainty: row.uncertainty,
    status: row.status as FindingStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function insertFindings(
  userId: string,
  unitId: string,
  mode: "proofread" | "setting",
  findings: NormalizedFinding[],
): Promise<AiFindingRow[]> {
  if (findings.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .insert(aiFindings)
    .values(
      findings.map((f) => ({
        id: crypto.randomUUID(),
        userId,
        unitId,
        mode,
        kind: f.kind,
        quoteText: f.quote,
        reason: f.reason,
        suggestion: f.suggestion,
        uncertainty: f.uncertainty,
        status: "pending" as const,
      })),
    )
    .returning();
  return rows.map(toRow);
}

export async function listFindings(userId: string, unitId: string): Promise<AiFindingRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(aiFindings)
    .where(and(eq(aiFindings.userId, userId), eq(aiFindings.unitId, unitId)))
    .orderBy(desc(aiFindings.createdAt))
    .limit(100);
  return rows.map(toRow);
}

export async function resolveFinding(
  userId: string,
  findingId: string,
  status: Exclude<FindingStatus, "pending">,
): Promise<boolean> {
  const db = await getDb();
  const where = and(eq(aiFindings.id, findingId), eq(aiFindings.userId, userId));
  const existing = await db
    .select({ id: aiFindings.id })
    .from(aiFindings)
    .where(where)
    .limit(1);
  if (existing.length === 0) return false;
  await db.update(aiFindings).set({ status }).where(where);
  return true;
}
