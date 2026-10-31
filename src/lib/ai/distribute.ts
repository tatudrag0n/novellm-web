import { and, eq } from "drizzle-orm";
import { getEffectivePlan } from "@/lib/billing/store";
import { getDb, type AppDb } from "@/lib/db";
import { runBatch } from "@/lib/db/batch";
import {
  characters,
  expressions,
  timelinePoints,
  works,
  worldTerms,
} from "@/lib/db/schema";
import { getSettingDocument } from "@/lib/settings/store";
import type { ExpressionType } from "@/lib/expressions/types";
import { callTextProvider, extractJson, isSarashina, isLocalProvider, ClientCallRequiredError } from "./client";
import { DISTRIBUTE_SYSTEM, distributeUser } from "./prompts";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface PlanCharacter {
  name: string;
  kana: string;
  role: string;
  age: string;
  appearance: string;
  personality: string;
  background: string;
  aliases: string[];
  notes: string;
}

export interface PlanTerm {
  term: string;
  reading: string;
  category: string;
  description: string;
  notes: string;
}

export interface PlanTimeline {
  title: string;
  dateLabel: string;
  description: string;
}

export interface PlanExpression {
  text: string;
  type: ExpressionType;
  intensity: number;
  emotionTags: string[];
  sceneTags: string[];
  usageConditions: string;
  avoidConditions: string;
}

export interface DistributionPlan {
  characters: PlanCharacter[];
  worldTerms: PlanTerm[];
  timeline: PlanTimeline[];
  expressions: PlanExpression[];
}

export interface DistributionCounts {
  characters: number;
  worldTerms: number;
  timeline: number;
  expressions: number;
  skipped: number;
}

const LIMITS = {
  characters: 30,
  worldTerms: 60,
  timeline: 40,
  expressions: 40,
};

const EXPRESSION_TYPES: ExpressionType[] = ["metaphor", "emotion", "scene", "action", "other"];
const EXPRESSION_TYPE_ALIASES: Record<string, ExpressionType> = {
  比喩: "metaphor",
  メタファー: "metaphor",
  感情: "emotion",
  情景: "scene",
  風景: "scene",
  動作: "action",
  行動: "action",
  その他: "other",
};

function str(value: unknown, max = 2000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function strArray(value: unknown, maxItems = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .slice(0, maxItems);
}

function expressionType(value: unknown): ExpressionType {
  const raw = str(value, 40).toLowerCase();
  if ((EXPRESSION_TYPES as string[]).includes(raw)) return raw as ExpressionType;
  return EXPRESSION_TYPE_ALIASES[raw] ?? "other";
}

function toIntensity(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 3;
  return Math.min(5, Math.max(1, Math.round(n)));
}

/** AI の出力を検証し、件数と文字数を制限する */
export function normalizeDistribution(raw: unknown): DistributionPlan {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const plan: DistributionPlan = {
    characters: [],
    worldTerms: [],
    timeline: [],
    expressions: [],
  };

  if (Array.isArray(obj.characters)) {
    for (const item of obj.characters) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const name = str(o.name, 100);
      if (name === "") continue;
      plan.characters.push({
        name,
        kana: str(o.kana, 100),
        role: str(o.role, 100),
        age: str(o.age, 100),
        appearance: str(o.appearance, 1000),
        personality: str(o.personality, 1000),
        background: str(o.background, 2000),
        aliases: strArray(o.aliases),
        notes: str(o.notes, 1000),
      });
      if (plan.characters.length >= LIMITS.characters) break;
    }
  }

  if (Array.isArray(obj.worldTerms)) {
    for (const item of obj.worldTerms) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const term = str(o.term, 100);
      if (term === "") continue;
      plan.worldTerms.push({
        term,
        reading: str(o.reading, 100),
        category: str(o.category, 100),
        description: str(o.description, 2000),
        notes: str(o.notes, 1000),
      });
      if (plan.worldTerms.length >= LIMITS.worldTerms) break;
    }
  }

  if (Array.isArray(obj.timeline)) {
    for (const item of obj.timeline) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const title = str(o.title, 200);
      if (title === "") continue;
      plan.timeline.push({
        title,
        dateLabel: str(o.dateLabel, 100),
        description: str(o.description, 2000),
      });
      if (plan.timeline.length >= LIMITS.timeline) break;
    }
  }

  if (Array.isArray(obj.expressions)) {
    for (const item of obj.expressions) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const text = str(o.text, 500);
      if (text === "") continue;
      plan.expressions.push({
        text,
        type: expressionType(o.type),
        intensity: toIntensity(o.intensity),
        emotionTags: strArray(o.emotionTags),
        sceneTags: strArray(o.sceneTags),
        usageConditions: str(o.usageConditions, 1000),
        avoidConditions: str(o.avoidConditions, 1000),
      });
      if (plan.expressions.length >= LIMITS.expressions) break;
    }
  }

  return plan;
}

export function countPlan(plan: DistributionPlan): DistributionCounts {
  return {
    characters: plan.characters.length,
    worldTerms: plan.worldTerms.length,
    timeline: plan.timeline.length,
    expressions: plan.expressions.length,
    skipped: 0,
  };
}

function key(value: string): string {
  return value.trim().toLowerCase();
}

async function existingKeys(db: AppDb, workId: string) {
  const [charRows, termRows, timelineRows, expressionRows] = await Promise.all([
    db.select({ name: characters.name }).from(characters).where(eq(characters.workId, workId)),
    db.select({ term: worldTerms.term }).from(worldTerms).where(eq(worldTerms.workId, workId)),
    db
      .select({ title: timelinePoints.title })
      .from(timelinePoints)
      .where(eq(timelinePoints.workId, workId)),
    db
      .select({ text: expressions.text })
      .from(expressions)
      .where(eq(expressions.workId, workId)),
  ]);
  return {
    characters: new Set(charRows.map((r) => key(r.name))),
    worldTerms: new Set(termRows.map((r) => key(r.term))),
    timeline: new Set(timelineRows.map((r) => key(r.title))),
    expressions: new Set(expressionRows.map((r) => key(r.text))),
  };
}

function existingSummary(keys: Awaited<ReturnType<typeof existingKeys>>): string {
  const parts: string[] = [];
  const add = (label: string, values: Set<string>) => {
    if (values.size === 0) return;
    const list = [...values].slice(0, 60).join(" / ");
    parts.push(`- ${label}: ${list}`);
  };
  add("人物", keys.characters);
  add("用語", keys.worldTerms);
  add("年表", keys.timeline);
  add("表現", keys.expressions);
  return parts.join("\n");
}

export interface PlanDistributionInput {
  workId: string;
  documentId: string;
  providerId?: string;
  clientText?: string;
  /** 分割処理の開始位置(文字) */
  offset?: number;
  /** 1 回あたりの文字数 */
  chunkSize?: number;
}

export interface PlanDistributionResult {
  plan: DistributionPlan;
  provider: string;
  model: string;
  documentTitle: string;
  offset: number;
  nextOffset: number;
  hasMore: boolean;
  totalChars: number;
  truncated: boolean;
}

/** 1 回の AI 呼び出しで扱う文字数。長い資料は分割して送る */
const DEFAULT_CHUNK = 3000;
const MAX_CHUNK = 8000;

export async function planDistribution(
  userId: string,
  input: PlanDistributionInput,
): Promise<PlanDistributionResult> {
  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) {
    throw new Error("AI が利用できません。AI設定を確認してください。");
  }
  const document = await getSettingDocument(userId, input.documentId);
  if (!document) throw new Error("設定資料が見つかりません");
  if (document.workId !== input.workId) throw new Error("作品が一致しません");
  const body = document.body.trim();
  if (body === "") throw new Error("設定資料の本文が空です");

  const offset = Math.max(0, Math.min(input.offset ?? 0, body.length));
  const chunkSize = Math.min(MAX_CHUNK, Math.max(1000, input.chunkSize ?? DEFAULT_CHUNK));
  const text = body.slice(offset, offset + chunkSize).trim();
  if (text === "") throw new Error("対象の本文がありません");

  const db = await getDb();
  const keys = await existingKeys(db, input.workId);
  let resultText: string;
if (input.clientText) {
  resultText = input.clientText;
} else if (isSarashina(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
  throw new ClientCallRequiredError({
    provider: {
      baseUrl: provider.baseUrl,
      model: provider.model,
      apiKey: provider.apiKey,
      protocol: provider.protocol,
    },
    system: DISTRIBUTE_SYSTEM,
    user: distributeUser(existingSummary(keys), text),
    maxTokens: 16000,
  });
} else {
  const result = await callTextProvider({
    provider,
    system: DISTRIBUTE_SYSTEM,
    user: distributeUser(existingSummary(keys), text),
    maxTokens: 16000,
    reasoningEffort: "low",
  });
  resultText = result.text;
  await recordAiUsage(userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });
}
const distributionPlan = normalizeDistribution(extractJson(resultText));
  const nextOffset = Math.min(offset + chunkSize, body.length);
  return {
    plan: distributionPlan,
    provider: provider.label,
    model: provider.model,
    documentTitle: document.title,
    offset,
    nextOffset,
    hasMore: nextOffset < body.length,
    totalChars: body.length,
    truncated: false,
  };
}

/** プレビュー済みの内容を保存する。既存と重複する項目は除外する */
export async function applyDistribution(
  userId: string,
  workId: string,
  plan: DistributionPlan,
): Promise<DistributionCounts> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.id, workId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("作品が見つかりません");

  const keys = await existingKeys(db, workId);
  const now = new Date();
  const queries: unknown[] = [];
  const counts: DistributionCounts = {
    characters: 0,
    worldTerms: 0,
    timeline: 0,
    expressions: 0,
    skipped: 0,
  };

  for (const c of plan.characters) {
    const k = key(c.name);
    if (keys.characters.has(k)) {
      counts.skipped++;
      continue;
    }
    keys.characters.add(k);
    queries.push(
      db.insert(characters).values({
        id: crypto.randomUUID(),
        workId,
        name: c.name,
        kana: c.kana,
        aliases: JSON.stringify(c.aliases),
        role: c.role,
        age: c.age,
        appearance: c.appearance,
        personality: c.personality,
        background: c.background,
        notes: c.notes,
      }),
    );
    counts.characters++;
  }

  for (const t of plan.worldTerms) {
    const k = key(t.term);
    if (keys.worldTerms.has(k)) {
      counts.skipped++;
      continue;
    }
    keys.worldTerms.add(k);
    queries.push(
      db.insert(worldTerms).values({
        id: crypto.randomUUID(),
        workId,
        term: t.term,
        reading: t.reading,
        category: t.category,
        description: t.description,
        notes: t.notes,
      }),
    );
    counts.worldTerms++;
  }

  if (plan.timeline.length > 0) {
    const rows = await db
      .select({ sortKey: timelinePoints.sortKey })
      .from(timelinePoints)
      .where(eq(timelinePoints.workId, workId));
    let next =
      rows.reduce((m, r) => Math.max(m, parseInt(r.sortKey, 10) || 0), 0) + 10;
    for (const p of plan.timeline) {
      const k = key(p.title);
      if (keys.timeline.has(k)) {
        counts.skipped++;
        continue;
      }
      keys.timeline.add(k);
      queries.push(
        db.insert(timelinePoints).values({
          id: crypto.randomUUID(),
          workId,
          title: p.title,
          dateLabel: p.dateLabel,
          description: p.description,
          sortKey: String(next),
        }),
      );
      next += 10;
      counts.timeline++;
    }
  }

  for (const e of plan.expressions) {
    const k = key(e.text);
    if (keys.expressions.has(k)) {
      counts.skipped++;
      continue;
    }
    keys.expressions.add(k);
    queries.push(
      db.insert(expressions).values({
        id: crypto.randomUUID(),
        workId,
        text: e.text,
        type: e.type,
        intensity: e.intensity,
        emotionTags: JSON.stringify(e.emotionTags),
        sceneTags: JSON.stringify(e.sceneTags),
        usageConditions: e.usageConditions,
        avoidConditions: e.avoidConditions,
      }),
    );
    counts.expressions++;
  }

  queries.push(db.update(works).set({ updatedAt: now }).where(eq(works.id, workId)));
  await runBatch(db, queries);
  return counts;
}
