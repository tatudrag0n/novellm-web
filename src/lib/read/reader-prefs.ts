import type { LayoutDirection } from "@/lib/layout/types";

/**
 * 読む画面の読者側設定（縦書き/横書き・文字サイズ）。
 * 作者のレイアウト設定とは別に、読者が自分の読みやすい向きと大きさを選べる。
 * 選択は localStorage に保存し、次回以降も維持する。
 */

export const READER_PREFS_STORAGE_KEY = "novellm-reader-prefs";

export const READER_FONT_SIZES = ["s", "m", "l"] as const;
export type ReaderFontSize = (typeof READER_FONT_SIZES)[number];

/** 小/中/大の本文サイズ(px)。中=18px を既定に、日本のWeb小説で読みやすい範囲に置く */
export const READER_FONT_SIZE_PX: Readonly<Record<ReaderFontSize, number>> = {
  s: 16,
  m: 18,
  l: 20,
};

export const READER_FONT_SIZE_LABEL: Readonly<Record<ReaderFontSize, string>> = {
  s: "小",
  m: "中",
  l: "大",
};

/** 読む画面の行間。作者レイアウトの行間には依存させず、読みやすさ優先で固定する */
export const READER_LINE_HEIGHT = 1.95;

/** 横書きの1行の目安文字数。画面が狭いときは自然に減る */
export const READER_CHARS_PER_LINE = 40;

export interface ReaderPrefs {
  direction: LayoutDirection;
  fontSize: ReaderFontSize;
}

/**
 * 保存済み設定を読む。未保存・壊れている場合は null を返し、
 * 呼び出し側で作者レイアウトの向きを既定にする。
 */
export function parseReaderPrefs(raw: string | null): ReaderPrefs | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    const direction =
      parsed.direction === "vertical" || parsed.direction === "horizontal"
        ? parsed.direction
        : null;
    const fontSize = READER_FONT_SIZES.includes(parsed.fontSize as ReaderFontSize)
      ? (parsed.fontSize as ReaderFontSize)
      : null;
    if (!direction || !fontSize) return null;
    return { direction, fontSize };
  } catch {
    return null;
  }
}

export function serializeReaderPrefs(prefs: ReaderPrefs): string {
  return JSON.stringify(prefs);
}
