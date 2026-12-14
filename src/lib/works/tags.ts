/** 作品のジャンル・タグの共通定義（クライアントからも安全に import できる純粋モジュール） */

/**
 * カテゴリ（ジャンル）一覧。
 * 先頭12種はカクヨムのジャンルと同名で、移植時にそのまま対応する。
 * 後半は Novellm 独自・旧表記（既存作品の genre 値を壊さないため残す）。
 */
export const WORK_GENRES = [
  "異世界ファンタジー",
  "現代ファンタジー",
  "SF",
  "恋愛",
  "ラブコメ",
  "現代ドラマ",
  "ホラー",
  "ミステリー",
  "エッセイ・ノンフィクション",
  "歴史・時代・伝奇",
  "創作論・評論",
  "詩・童話・その他",
  "二次創作",
  "日常・ほのぼの",
  "バトル・冒険",
  "文芸・一般",
  "歴史・時代",
  "詩・エッセイ",
  "その他",
] as const;

export type WorkGenre = (typeof WORK_GENRES)[number];

/** 作品の形式。長編 / 短編 */
export type WorkLengthType = "long" | "short";

export const WORK_LENGTH_TYPES: { value: WorkLengthType; label: string }[] = [
  { value: "long", label: "長編" },
  { value: "short", label: "短編" },
];

export function lengthTypeLabel(value: string | null | undefined): string {
  return value === "short" ? "短編" : "長編";
}

export function normalizeLengthType(value: unknown): WorkLengthType {
  return value === "short" ? "short" : "long";
}

/** カクヨム等の外部カテゴリ名 → Novellm のカテゴリ名。未知の値は落とさずそのまま返す */
const GENRE_ALIASES: Record<string, string> = {
  "歴史・時代・伝奇": "歴史・時代・伝奇",
  "時代・歴史": "歴史・時代・伝奇",
  "歴史": "歴史・時代・伝奇",
  "エッセイ": "エッセイ・ノンフィクション",
  "ノンフィクション": "エッセイ・ノンフィクション",
  "詩": "詩・童話・その他",
  "童話": "詩・童話・その他",
  "評論": "創作論・評論",
  "創作論": "創作論・評論",
};

export function normalizeGenre(raw: string | null | undefined): string {
  const value = (raw ?? "").trim().slice(0, 50);
  if (value === "") return "";
  if ((WORK_GENRES as readonly string[]).includes(value)) return value;
  return GENRE_ALIASES[value] ?? value;
}

export function parseTags(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((tag): tag is string => typeof tag === "string").slice(0, 10);
  } catch {
    return [];
  }
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().slice(0, 30);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
    if (result.length >= 10) break;
  }
  return result;
}
