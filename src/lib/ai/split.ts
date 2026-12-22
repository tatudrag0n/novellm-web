import { getEffectivePlan } from "@/lib/billing/store";
import { splitText, type SplitSegment } from "@/lib/works/distribute-rule";
import {
  ClientCallRequiredError,
  callTextProvider,
  extractJson,
  isClientCallProvider,
} from "./client";
import { recordAiUsage } from "./quota";
import { SPLIT_SYSTEM, splitUser } from "./split-prompts";
import { resolveTextProvider } from "./system-provider";

/** 1 回の AI 呼び出しに渡す本文の上限(文字) */
export const AI_SPLIT_CHUNK_CHARS = 12_000;
/** 受け付ける本文全体の上限(文字) */
export const AI_SPLIT_MAX_CHARS = 240_000;
const SPLIT_MAX_TOKENS = 8_000;
const MAX_SECTIONS = 40;

/** AI が返す分割案(タイトルと、その話の先頭行) */
export interface SplitPoint {
  title: string;
  firstLine: string;
}

export interface PlanBodySplitInput {
  text: string;
  providerId?: string;
  /** クライアント実行(クライアント実行プロバイダー等)の結果 */
  clientText?: string;
  maxCharsPerUnit?: number;
}

export interface PlanBodySplitResult {
  sections: SplitSegment[];
  provider: string;
  model: string;
  /** AI ではなくルール分割になったブロックがあった */
  fallback: boolean;
}

function clampInt(value: unknown, min: number, max: number, fallbackValue: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallbackValue;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/** AI の返答(JSON)から分割案を取り出す。壊れた要素は捨てる */
export function normalizeSplitPoints(raw: unknown): SplitPoint[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const sections = (raw as { sections?: unknown }).sections;
    if (Array.isArray(sections)) list = sections;
  }

  const points: SplitPoint[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rawTitle = (item as { title?: unknown }).title;
    const rawFirstLine = (item as { firstLine?: unknown }).firstLine;
    const firstLine = typeof rawFirstLine === "string" ? rawFirstLine.trim() : "";
    if (firstLine === "") continue;
    const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
    points.push({
      title: (title === "" ? "無題" : title).slice(0, 80),
      firstLine: firstLine.slice(0, 200),
    });
  }
  return points;
}

/** 先頭行を本文から探す。完全一致しなければ短い前置きで再試行する */
function findFirstLine(text: string, firstLine: string, from: number): number {
  const candidates = [firstLine, firstLine.trim()];
  const head = firstLine.slice(0, 24);
  if (head !== firstLine) candidates.push(head);
  for (const candidate of candidates) {
    if (candidate === "") continue;
    const index = text.indexOf(candidate, from);
    if (index >= 0) return index;
  }
  return -1;
}

/** 見出し行の判定(「第2話 到着」「# 章題」「◆ 場面」など) */
const HEADING_RE = /^(第[0-9０-９一二三四五六七八九十百千]+[話章節部幕編]|#{1,6}\s|[◆◇■□●○▲△▼▽★☆※])/;

/** 直前の行が見出しならその行頭を返す(見出しを次の話に含めるため) */
function previousHeadingStart(text: string, lineStart: number): number | null {
  const prevLineEnd = lineStart - 1;
  if (prevLineEnd <= 0) return null;
  const prevLineStart = text.lastIndexOf("\n", prevLineEnd - 1) + 1;
  const prevLine = text.slice(prevLineStart, prevLineEnd).trim();
  if (prevLine === "" || prevLine.length > 30) return null;
  return HEADING_RE.test(prevLine) ? prevLineStart : null;
}

/** 境界を行頭へ寄せる。直前が見出しならその行頭まで戻す */
function alignBoundary(text: string, hit: number, min: number): number {
  if (hit === 0) return 0;
  const lineStart = text.lastIndexOf("\n", hit - 1) + 1;
  if (lineStart <= min) return hit;
  if (lineStart < hit) return lineStart;
  const headingStart = previousHeadingStart(text, lineStart);
  if (headingStart !== null && headingStart > min) return headingStart;
  return hit;
}

/**
 * 分割案を元の本文へ適用して切り出す。
 *
 * AI に本文を書き直させず「境界の位置」だけを使うため、本文は 1 文字も失われない。
 * 境界は行頭へ寄せ、直前が見出し行ならその行頭まで戻す(見出しを次の話に含めるため)。
 * 見つからない先頭行は捨て、先頭の案が本文途中を指す場合は先頭まで含める。
 */
export function locateSections(text: string, points: SplitPoint[]): SplitSegment[] {
  if (text === "" || points.length === 0) return [];
  const positions: { pos: number; title: string }[] = [];
  let cursor = 0;
  for (const point of points) {
    const hit = findFirstLine(text, point.firstLine, cursor);
    if (hit < 0) continue;
    const previous = positions[positions.length - 1];
    const pos = alignBoundary(text, hit, previous ? previous.pos : 0);
    if (previous && pos <= previous.pos) continue;
    positions.push({ pos, title: point.title });
    cursor = hit + 1;
  }
  if (positions.length === 0) return [];
  // 最初の境界より前の本文も 1 話目に含める(取りこぼしを防ぐ)
  positions[0] = { pos: 0, title: positions[0].title };

  return positions.map((entry, index) => ({
    title: entry.title,
    body: text.slice(entry.pos, index + 1 < positions.length ? positions[index + 1].pos : text.length),
  }));
}

/**
 * 本文を AI で話単位に分割する。
 *
 * - 長い本文は AI の文脈に収まるよう 12,000 文字ごとのブロックに分けて順に処理する
 * - クライアント実行が必要なプロバイダーは 1 ブロックだけ処理し、
 *   残りはルール分割へフォールバックする(呼び出し側で clientText を再送する想定)
 * - AI が境界を返さないブロックはルール分割で補う
 */
export async function planBodySplit(
  userId: string,
  input: PlanBodySplitInput,
): Promise<PlanBodySplitResult> {
  const text = (input.text ?? "").trim();
  if (text === "") throw new Error("分割する本文がありません");
  if (text.length > AI_SPLIT_MAX_CHARS) {
    throw new Error(`本文が長すぎます(最大 ${AI_SPLIT_MAX_CHARS.toLocaleString()} 文字)`);
  }

  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const maxCharsPerUnit = clampInt(input.maxCharsPerUnit, 500, 20_000, 6_000);
  const blocks =
    text.length <= AI_SPLIT_CHUNK_CHARS
      ? [text]
      : splitText(text, { mode: "chars", maxCharsPerUnit: AI_SPLIT_CHUNK_CHARS }).map(
          (segment) => segment.body,
        );

  const sections: SplitSegment[] = [];
  let fallback = false;
  let clientText = input.clientText;

  for (const block of blocks) {
    const user = splitUser(block, { maxCharsPerUnit, maxSections: MAX_SECTIONS });
    let resultText = "";

    if (clientText) {
      resultText = clientText;
      clientText = undefined;
    } else if (isClientCallProvider(provider.baseUrl)) {      // クライアント実行は 1 回の再送しか扱えないため、長文の残りはルール分割で補う
      if (blocks.length > 1) {
        sections.push(...splitText(block, { mode: "heading", maxCharsPerUnit }));
        fallback = true;
        continue;
      }
      throw new ClientCallRequiredError({
          provider: {
            baseUrl: provider.baseUrl,
            model: provider.model,
            apiKey: provider.apiKey,
            protocol: provider.protocol,
          },
          system: SPLIT_SYSTEM,
          user,
          maxTokens: SPLIT_MAX_TOKENS,
      });
    } else {
      const result = await callTextProvider({
        provider,
        system: SPLIT_SYSTEM,
        user,
        maxTokens: SPLIT_MAX_TOKENS,
        reasoningEffort: "low",
      });
      resultText = result.text;
      await recordAiUsage(userId, {
        textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
        costUsd: result.usage?.costUsd,
      });
    }

    let located: SplitSegment[] = [];
    try {
      located = locateSections(block, normalizeSplitPoints(extractJson(resultText)));
    } catch {
      located = [];
    }
    if (located.length === 0) {
      sections.push(...splitText(block, { mode: "heading", maxCharsPerUnit }));
      fallback = true;
    } else {
      sections.push(...located);
    }
  }

  const cleaned = sections.filter((section) => section.body.trim() !== "" || sections.length === 1);
  if (cleaned.length === 0) throw new Error("AI が分割案を返しませんでした");

  return {
    sections: cleaned,
    provider: provider.label,
    model: provider.model,
    fallback,
  };
}
