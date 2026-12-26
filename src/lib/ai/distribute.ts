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
import { callTextProvider, extractJson, isClientCallProvider, isLocalProvider, ClientCallRequiredError } from "./client";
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

/** 重複判定・原文照合用の正規化。全角半角・空白・中黒の揺れを吸収する */
export function normalizeKey(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・･·]/g, "");
}

const TERM_CATEGORIES = [
  "地名",
  "組織",
  "種族",
  "物品",
  "能力・魔法",
  "制度",
  "概念",
  "その他",
] as const;

const TERM_CATEGORY_ALIASES: Record<string, string> = {
  場所: "地名",
  地域: "地名",
  都市: "地名",
  国: "地名",
  団体: "組織",
  勢力: "組織",
  学校: "組織",
  ギルド: "組織",
  民族: "種族",
  生物: "種族",
  アイテム: "物品",
  道具: "物品",
  武器: "物品",
  能力: "能力・魔法",
  魔法: "能力・魔法",
  スキル: "能力・魔法",
  技術: "能力・魔法",
  法律: "制度",
  政治: "制度",
  経済: "制度",
  宗教: "概念",
  思想: "概念",
  歴史: "概念",
  世界観: "概念",
};

function termCategory(value: unknown): string {
  const raw = str(value, 100);
  if (raw === "") return "";
  if ((TERM_CATEGORIES as readonly string[]).includes(raw)) return raw;
  return TERM_CATEGORY_ALIASES[raw] ?? raw;
}

/** 重複した人物を統合する。空欄は後から来た値で埋める */
function mergeCharacter(target: PlanCharacter, add: PlanCharacter): void {
  for (const field of ["kana", "role", "age", "appearance", "personality", "background", "notes"] as const) {
    if (target[field] === "" && add[field] !== "") target[field] = add[field];
  }
  const seen = new Set(target.aliases.map(normalizeKey));
  for (const alias of [...add.aliases, add.name]) {
    const k = normalizeKey(alias);
    if (k !== normalizeKey(target.name) && !seen.has(k)) {
      seen.add(k);
      target.aliases.push(alias);
    }
  }
}

function mergeTerm(target: PlanTerm, add: PlanTerm): void {
  for (const field of ["reading", "category", "description", "notes"] as const) {
    if (target[field] === "" && add[field] !== "") target[field] = add[field];
  }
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
      const character: PlanCharacter = {
        name,
        kana: str(o.kana, 100),
        role: str(o.role, 100),
        age: str(o.age, 100),
        appearance: str(o.appearance, 1000),
        personality: str(o.personality, 1000),
        background: str(o.background, 2000),
        aliases: strArray(o.aliases).filter(
          (a) => normalizeKey(a) !== normalizeKey(name),
        ),
        notes: str(o.notes, 1000),
      };
      // 本名・別名のどちらかが一致したら同一人物として統合する
      const nameKey = normalizeKey(name);
      const aliasKeys = new Set(character.aliases.map(normalizeKey));
      const existing = plan.characters.find(
        (c) =>
          normalizeKey(c.name) === nameKey ||
          c.aliases.some((a) => normalizeKey(a) === nameKey) ||
          aliasKeys.has(normalizeKey(c.name)),
      );
      if (existing) {
        mergeCharacter(existing, character);
        continue;
      }
      plan.characters.push(character);
      if (plan.characters.length >= LIMITS.characters) break;
    }
  }

  // 人物として出た名前・別名は用語に重複させない
  const characterKeys = new Set<string>();
  for (const c of plan.characters) {
    characterKeys.add(normalizeKey(c.name));
    for (const a of c.aliases) characterKeys.add(normalizeKey(a));
  }

  if (Array.isArray(obj.worldTerms)) {
    for (const item of obj.worldTerms) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const term = str(o.term, 100);
      if (term === "") continue;
      if (characterKeys.has(normalizeKey(term))) continue;
      const planTerm: PlanTerm = {
        term,
        reading: str(o.reading, 100),
        category: termCategory(o.category),
        description: str(o.description, 2000),
        notes: str(o.notes, 1000),
      };
      const existing = plan.worldTerms.find(
        (t) => normalizeKey(t.term) === normalizeKey(term),
      );
      if (existing) {
        mergeTerm(existing, planTerm);
        continue;
      }
      plan.worldTerms.push(planTerm);
      if (plan.worldTerms.length >= LIMITS.worldTerms) break;
    }
  }

  if (Array.isArray(obj.timeline)) {
    const seen = new Set<string>();
    for (const item of obj.timeline) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const title = str(o.title, 200);
      if (title === "") continue;
      const k = normalizeKey(title);
      if (seen.has(k)) continue;
      seen.add(k);
      plan.timeline.push({
        title,
        dateLabel: str(o.dateLabel, 100),
        description: str(o.description, 2000),
      });
      if (plan.timeline.length >= LIMITS.timeline) break;
    }
  }

  if (Array.isArray(obj.expressions)) {
    const seen = new Set<string>();
    for (const item of obj.expressions) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const text = str(o.text, 500);
      if (text === "") continue;
      const k = normalizeKey(text);
      if (seen.has(k)) continue;
      seen.add(k);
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

/**
 * 資料中に表記が見つからない項目を落とす(幻覚・言い換えの混入防止)。
 * 人物・用語は名前か別名か読みのどれか、表現は本文そのものが資料中にあること。
 * 年表は題名が要約になり得るため対象外。
 */
export function filterUngrounded(
  plan: DistributionPlan,
  sourceText: string,
): DistributionPlan {
  const source = normalizeKey(sourceText).replace(/[、。！？!?「」『』（）()【】\[\]・…ー〜~]/g, "");
  const appears = (value: string): boolean => {
    const v = normalizeKey(value).replace(/[、。！？!?「」『』（）()【】\[\]・…ー〜~]/g, "");
    return v !== "" && source.includes(v);
  };
  return {
    characters: plan.characters.filter(
      (c) => appears(c.name) || c.aliases.some(appears) || appears(c.kana),
    ),
    worldTerms: plan.worldTerms.filter(
      (t) => appears(t.term) || appears(t.reading),
    ),
    timeline: plan.timeline,
    expressions: plan.expressions.filter((e) => appears(e.text)),
  };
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
  return normalizeKey(value);
}

async function existingKeys(db: AppDb, workId: string) {
  const [charRows, termRows, timelineRows, expressionRows] = await Promise.all([
    db
      .select({ name: characters.name, aliases: characters.aliases })
      .from(characters)
      .where(eq(characters.workId, workId)),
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
  const characterKeys = new Set<string>();
  for (const row of charRows) {
    characterKeys.add(key(row.name));
    try {
      const aliases = JSON.parse(row.aliases) as unknown;
      if (Array.isArray(aliases)) {
        for (const a of aliases) {
          if (typeof a === "string" && a.trim() !== "") characterKeys.add(key(a));
        }
      }
    } catch {
      // 壊れた aliases は無視する
    }
  }
  return {
    characters: characterKeys,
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

/**
 * 分割位置を段落・見出しの境界に寄せる。
 * 項目の途中で切ると前後の文脈が失われ、誤分類と重複の原因になる。
 */
export function snapChunkEnd(body: string, offset: number, chunkSize: number): number {
  const hardEnd = Math.min(offset + chunkSize, body.length);
  if (hardEnd >= body.length) return body.length;
  // 後半 40% の範囲で、見出し行の直前 > 空行 > 改行 の順に境界を探す
  const floor = offset + Math.floor(chunkSize * 0.6);
  const slice = body.slice(floor, hardEnd);
  const heading = slice.lastIndexOf("\n#");
  if (heading > 0) return floor + heading + 1;
  const blank = slice.lastIndexOf("\n\n");
  if (blank > 0) return floor + blank + 2;
  const newline = slice.lastIndexOf("\n");
  if (newline > 0) return floor + newline + 1;
  return hardEnd;
}

/** offset より前にある直近の見出し行。分割で文脈が切れるのを補う */
export function headingContextBefore(body: string, offset: number): string {
  if (offset <= 0) return "";
  const lines = body.slice(0, offset).split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (/^#{1,6}\s/.test(line) || /^【.+】$/.test(line) || /^■/.test(line)) {
      return line.slice(0, 200);
    }
  }
  return "";
}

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
  const nextOffset = snapChunkEnd(body, offset, chunkSize);
  const text = body.slice(offset, nextOffset).trim();
  if (text === "") throw new Error("対象の本文がありません");
  const db = await getDb();
  const keys = await existingKeys(db, input.workId);
  const prompt = distributeUser(
    existingSummary(keys),
    text,
    headingContextBefore(body, offset),
  );
  let resultText: string;
  if (input.clientText) {
    resultText = input.clientText;
  } else if (isClientCallProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system: DISTRIBUTE_SYSTEM,
      user: prompt,
      maxTokens: 16000,
    });
  } else {
    const call = async (user: string) => {
      const result = await callTextProvider({
        provider,
        system: DISTRIBUTE_SYSTEM,
        user,
        maxTokens: 16000,
        reasoningEffort: "low",
      });
      await recordAiUsage(userId, {
        textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
        costUsd: result.usage?.costUsd,
      });
      return result.text;
    };
    resultText = await call(prompt);
    try {
      extractJson(resultText);
    } catch {
      // JSON で返らなかった場合だけ、形式を念押しして 1 回だけ再試行する
      resultText = await call(
        `${prompt}\n\n# 注意\n前回の応答は JSON として読めませんでした。説明文やコードフェンスを付けず、指定形式の JSON だけを返してください。`,
      );
    }
  }
  const distributionPlan = filterUngrounded(
    normalizeDistribution(extractJson(resultText)),
    text,
  );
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
    // 別名でも後続の重複(別名で出た同一人物・用語への混入)を止める
    for (const alias of c.aliases) keys.characters.add(key(alias));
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
    if (keys.worldTerms.has(k) || keys.characters.has(k)) {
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
