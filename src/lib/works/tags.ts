/** 作品のジャンル・タグの共通定義（クライアントからも安全に import できる純粋モジュール） */

export const WORK_GENRES = [
  "異世界ファンタジー",
  "現代ファンタジー",
  "SF",
  "恋愛",
  "ミステリー",
  "ホラー",
  "歴史・時代",
  "日常・ほのぼの",
  "バトル・冒険",
  "文芸・一般",
  "詩・エッセイ",
  "その他",
] as const;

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
