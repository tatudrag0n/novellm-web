/**
 * AI 生成度（来歴）の中核ロジック。DB に依存しない純粋関数のみ。
 *
 * Novellm 内で書かれた本文は、保存のたびに段落単位で来歴を判定する:
 * - human: ユーザーが手入力した
 * - ai: AI が生成した（AI チャットの保存、AI パネルの挿入ヒント）
 * - ai_edited: AI が生成した段落をユーザーが手直しした（類似度で AI 寄与を按分）
 * - paste: 外部から貼り付けた
 * - unknown: 来歴の記録開始前・復元・取り込みなどで判定できない
 *
 * これは外部テキストへの「AI 検出」ではなく、サービス内の制作記録に基づく
 * 来歴表示である。手で打ち直された AI 文など、原理的に判定できないものは
 * そのまま human になる（限界は公開ページにも明記する）。
 */

export type ParaSource = "human" | "ai" | "ai_edited" | "paste" | "unknown";

export interface ParaSegment {
  /** 段落テキストのハッシュ（正規化済み） */
  h: string;
  s: ParaSource;
  /** 段落の文字数 */
  c: number;
  /** ai_edited のときの AI 寄与率 0..1（類似度）。それ以外は未設定 */
  w?: number;
}

export interface ProvenanceTotals {
  total: number;
  human: number;
  ai: number;
  aiEdited: number;
  /** AI 寄与として数える文字数（ai + ai_edited × 類似度） */
  aiWeighted: number;
  paste: number;
  unknown: number;
  /** AI 度 0..1（aiWeighted / total） */
  aiRate: number;
}

/** 来歴ポリシーの版。集計ルールを変えたら上げる（公開証明に記録される） */
export const PROVENANCE_POLICY_VERSION = "prov-1";

/** 段落テキストの正規化（前後空白・連続空白の吸収） */
export function normalizeParagraph(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** FNV-1a 32bit ハッシュ（衝突耐性は不要な用途向けの軽量実装） */
export function paragraphHash(text: string): string {
  const normalized = normalizeParagraph(text);
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** プレーンテキストを段落（空行区切りではなく行単位）に分ける */
export function splitParagraphs(plainText: string): string[] {
  return plainText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** 文字バイグラムの Dice 係数（0..1）。手直し量の目安に使う */
export function diceSimilarity(a: string, b: string): number {
  const x = normalizeParagraph(a);
  const y = normalizeParagraph(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < x.length - 1; i++) {
    const key = x.slice(i, i + 2);
    bigrams.set(key, (bigrams.get(key) ?? 0) + 1);
  }
  let hit = 0;
  for (let i = 0; i < y.length - 1; i++) {
    const key = y.slice(i, i + 2);
    const left = bigrams.get(key) ?? 0;
    if (left > 0) {
      hit++;
      bigrams.set(key, left - 1);
    }
  }
  return (2 * hit) / (x.length - 1 + (y.length - 1));
}

export interface ClassifyOptions {
  /** 保存理由。ai_adopt は AI チャット経由の保存 */
  reason: "auto" | "manual" | "restore" | "ai_adopt";
  /** クライアントが申告した AI 挿入段落のハッシュ */
  aiHashes?: ReadonlySet<string>;
  /** クライアントが検知した貼り付け段落のハッシュ */
  pasteHashes?: ReadonlySet<string>;
  /** 旧段落のテキスト（類似判定用）。segments と同じ順序 */
  oldTexts?: readonly string[];
}

const SIMILARITY_THRESHOLD = 0.5;
const SIMILARITY_MAX_PARAGRAPHS = 400;

/**
 * 前回の来歴と今回の段落テキストから、新しい来歴を決める。
 * 判定順: AI/貼付ヒント → 完全一致で継承 → 類似段落の継承（手直し判定）→ 新規。
 */
export function classifyParagraphs(
  oldSegments: readonly ParaSegment[],
  newTexts: readonly string[],
  opts: ClassifyOptions,
): ParaSegment[] {
  const aiHashes = opts.aiHashes ?? new Set<string>();
  const pasteHashes = opts.pasteHashes ?? new Set<string>();
  const hasBaseline = oldSegments.length > 0;

  // 完全一致で消費できる旧セグメント（ハッシュ → 残り個数と代表セグメント）
  const remaining = new Map<string, ParaSegment[]>();
  for (const seg of oldSegments) {
    const list = remaining.get(seg.h);
    if (list) list.push(seg);
    else remaining.set(seg.h, [seg]);
  }
  // 類似判定用に、旧セグメントとテキストのペアを消費管理する
  const oldPool: { seg: ParaSegment; text: string; used: boolean }[] = oldSegments.map(
    (seg, i) => ({ seg, text: opts.oldTexts?.[i] ?? "", used: false }),
  );
  const canSimilarity =
    hasBaseline &&
    oldSegments.length <= SIMILARITY_MAX_PARAGRAPHS &&
    newTexts.length <= SIMILARITY_MAX_PARAGRAPHS &&
    oldPool.every((p) => p.text !== "");

  const takeExact = (h: string): ParaSegment | null => {
    const list = remaining.get(h);
    if (!list || list.length === 0) return null;
    const seg = list.shift()!;
    const poolItem = oldPool.find((p) => !p.used && p.seg === seg);
    if (poolItem) poolItem.used = true;
    return seg;
  };

  const result: ParaSegment[] = [];
  for (const rawText of newTexts) {
    const text = normalizeParagraph(rawText);
    if (text === "") continue;
    const h = paragraphHash(text);
    const c = text.length;

    if (aiHashes.has(h)) {
      takeExact(h);
      result.push({ h, s: "ai", c });
      continue;
    }
    if (pasteHashes.has(h)) {
      takeExact(h);
      result.push({ h, s: "paste", c });
      continue;
    }
    const exact = takeExact(h);
    if (exact) {
      result.push({ h, s: exact.s, c, ...(exact.w !== undefined ? { w: exact.w } : {}) });
      continue;
    }
    if (!hasBaseline) {
      // 記録開始前の本文は判定できない。ただし AI チャットの新規保存だけは AI と分かる
      result.push({ h, s: opts.reason === "ai_adopt" ? "ai" : "unknown", c });
      continue;
    }
    if (canSimilarity) {
      let best: { item: (typeof oldPool)[number]; score: number } | null = null;
      for (const item of oldPool) {
        if (item.used) continue;
        const score = diceSimilarity(item.text, text);
        if (score >= SIMILARITY_THRESHOLD && (!best || score > best.score)) {
          best = { item, score };
        }
      }
      if (best) {
        best.item.used = true;
        const from = best.item.seg.s;
        if (from === "ai" || from === "ai_edited") {
          result.push({ h, s: "ai_edited", c, w: Math.round(best.score * 100) / 100 });
        } else {
          result.push({ h, s: from, c });
        }
        continue;
      }
    }
    // まったくの新規段落
    if (opts.reason === "ai_adopt") result.push({ h, s: "ai", c });
    else if (opts.reason === "restore") result.push({ h, s: "unknown", c });
    else result.push({ h, s: "human", c });
  }
  return result;
}

/** セグメント列から内訳を集計する */
export function summarizeSegments(segments: readonly ParaSegment[]): ProvenanceTotals {
  const totals: ProvenanceTotals = {
    total: 0,
    human: 0,
    ai: 0,
    aiEdited: 0,
    aiWeighted: 0,
    paste: 0,
    unknown: 0,
    aiRate: 0,
  };
  for (const seg of segments) {
    totals.total += seg.c;
    switch (seg.s) {
      case "human":
        totals.human += seg.c;
        break;
      case "ai":
        totals.ai += seg.c;
        totals.aiWeighted += seg.c;
        break;
      case "ai_edited":
        totals.aiEdited += seg.c;
        totals.aiWeighted += seg.c * (seg.w ?? 0.5);
        break;
      case "paste":
        totals.paste += seg.c;
        break;
      case "unknown":
        totals.unknown += seg.c;
        break;
    }
  }
  totals.aiWeighted = Math.round(totals.aiWeighted);
  totals.aiRate = totals.total > 0 ? totals.aiWeighted / totals.total : 0;
  return totals;
}

/** 複数の集計を合算する（作品全体の内訳用） */
export function mergeTotals(list: readonly ProvenanceTotals[]): ProvenanceTotals {
  const merged: ProvenanceTotals = {
    total: 0,
    human: 0,
    ai: 0,
    aiEdited: 0,
    aiWeighted: 0,
    paste: 0,
    unknown: 0,
    aiRate: 0,
  };
  for (const t of list) {
    merged.total += t.total;
    merged.human += t.human;
    merged.ai += t.ai;
    merged.aiEdited += t.aiEdited;
    merged.aiWeighted += t.aiWeighted;
    merged.paste += t.paste;
    merged.unknown += t.unknown;
  }
  merged.aiRate = merged.total > 0 ? merged.aiWeighted / merged.total : 0;
  return merged;
}
