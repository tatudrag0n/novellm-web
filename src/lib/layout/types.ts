/**
 * 作品ごとの組版(レイアウト)設定。
 *
 * 保存先は既存の setting_documents テーブル(kind 列は無い)を使い、
 * sourceName = "__layout__" を判別子にして body に JSON を格納する。
 * 詳細は src/lib/layout/repository.ts を参照。
 */

export const LAYOUT_DIRECTIONS = ["horizontal", "vertical"] as const;
export type LayoutDirection = (typeof LAYOUT_DIRECTIONS)[number];

export const LAYOUT_FONT_FAMILIES = ["serif", "sans"] as const;
export type LayoutFontFamily = (typeof LAYOUT_FONT_FAMILIES)[number];

/** 段組。1段=通常、2段=雑誌の段組み風 */
export type LayoutColumns = 1 | 2;

export interface WorkLayout {
  /** 縦書き / 横書き */
  direction: LayoutDirection;
  /** 明朝(serif) / ゴシック(sans) */
  fontFamily: LayoutFontFamily;
  /** 文字サイズ(px) */
  fontSize: number;
  /** 行間(倍率) */
  lineHeight: number;
  /** 字間(em) */
  letterSpacing: number;
  /** 余白(px)。横書きは上下左右、縦書きは右端以外の内側余白になる */
  padding: number;
  /** 段組(1/2) */
  columns: LayoutColumns;
  /** 1行の文字数 */
  charsPerLine: number;
  /** 1ページの行数 */
  linesPerPage: number;
  /** ページビュー(紙面風の枠と影を出す) */
  pageView: boolean;
}

/** 数値項目の許容範囲。UI のスライダーもこの値を使う */
export const LAYOUT_LIMITS = {
  fontSize: { min: 12, max: 32, step: 1, unit: "px" },
  lineHeight: { min: 1.2, max: 3, step: 0.05, unit: "倍" },
  letterSpacing: { min: 0, max: 0.3, step: 0.01, unit: "em" },
  padding: { min: 0, max: 120, step: 4, unit: "px" },
  charsPerLine: { min: 20, max: 80, step: 1, unit: "字" },
  linesPerPage: { min: 10, max: 60, step: 1, unit: "行" },
} as const;

export type LayoutNumericKey = keyof typeof LAYOUT_LIMITS;

export const LAYOUT_FONT_STACKS: Readonly<Record<LayoutFontFamily, string>> = {
  serif: '"Yu Mincho", "YuMincho", "Noto Serif JP", serif',
  sans: '"Yu Gothic UI", "YuGothic", "Noto Sans JP", sans-serif',
};

/** ページビュー時の影。ダーク/ライトどちらでも輪郭が出るようにする */
export const LAYOUT_PAGE_SHADOW =
  "0 18px 48px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(127, 127, 127, 0.25)";

/** 既定のレイアウト。既存 .novel-editor の見た目(17px/2.1/明朝)に合わせてある */
export const DEFAULT_LAYOUT: WorkLayout = {
  direction: "horizontal",
  fontFamily: "serif",
  fontSize: LAYOUT_LIMITS.fontSize.min + 5,
  lineHeight: 2.1,
  letterSpacing: 0,
  padding: 32,
  columns: 1,
  charsPerLine: 40,
  linesPerPage: 26,
  pageView: false,
};

/** body に保存する JSON のスキーマ版。将来の移行用 */
export const LAYOUT_VERSION = 1;

const NUMERIC_DECIMALS: Record<LayoutNumericKey, number> = {
  fontSize: 0,
  lineHeight: 2,
  letterSpacing: 3,
  padding: 0,
  charsPerLine: 0,
  linesPerPage: 0,
};

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function clampNumeric(key: LayoutNumericKey, value: unknown): number {
  const limit = LAYOUT_LIMITS[key];
  const fallback = DEFAULT_LAYOUT[key];
  const num = toFiniteNumber(value);
  if (num === null) return fallback;
  const clamped = Math.min(limit.max, Math.max(limit.min, num));
  const factor = 10 ** NUMERIC_DECIMALS[key];
  return Math.round(clamped * factor) / factor;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeDirection(value: unknown): LayoutDirection {
  return value === "vertical" || value === "horizontal" ? value : DEFAULT_LAYOUT.direction;
}

function normalizeFontFamily(value: unknown): LayoutFontFamily {
  return value === "serif" || value === "sans" ? value : DEFAULT_LAYOUT.fontFamily;
}

function normalizeColumns(value: unknown): LayoutColumns {
  if (value === 2 || value === "2") return 2;
  return 1;
}

function normalizePageView(value: unknown): boolean {
  if (value === true || value === "true" || value === 1) return true;
  return false;
}

/**
 * 外部入力(API のリクエスト・DB の JSON・フォーム値)を WorkLayout に正規化する。
 * - 数値は範囲内へクランプし、桁を丸める
 * - 不正値・欠損は既定値へフォールバックする
 * - 未知のキーは無視する(部分指定を許容する)
 */
export function normalizeLayout(input: unknown): WorkLayout {
  const source = isRecord(input) ? input : {};
  return {
    direction: normalizeDirection(source.direction),
    fontFamily: normalizeFontFamily(source.fontFamily),
    fontSize: clampNumeric("fontSize", source.fontSize),
    lineHeight: clampNumeric("lineHeight", source.lineHeight),
    letterSpacing: clampNumeric("letterSpacing", source.letterSpacing),
    padding: clampNumeric("padding", source.padding),
    columns: normalizeColumns(source.columns),
    charsPerLine: clampNumeric("charsPerLine", source.charsPerLine),
    linesPerPage: clampNumeric("linesPerPage", source.linesPerPage),
    pageView: normalizePageView(source.pageView),
  };
}

/** 既定レイアウトの複製(共有参照を返さない) */
export function createDefaultLayout(): WorkLayout {
  return { ...DEFAULT_LAYOUT };
}

function formatNumber(value: number): string {
  return String(value);
}

/**
 * WorkLayout を CSS カスタムプロパティへ変換する。
 * 値はすべて文字列で、`--novel-` 接頭辞を付ける。
 */
export function layoutToCssVars(layout: WorkLayout): Record<string, string> {
  const normalized = normalizeLayout(layout);
  return {
    "--novel-font-family": LAYOUT_FONT_STACKS[normalized.fontFamily],
    "--novel-font-size": `${normalized.fontSize}px`,
    "--novel-line-height": formatNumber(normalized.lineHeight),
    "--novel-letter-spacing": `${formatNumber(normalized.letterSpacing)}em`,
    "--novel-padding": `${normalized.padding}px`,
    "--novel-columns": String(normalized.columns),
    "--novel-column-gap": normalized.columns === 2 ? "2.5em" : "0em",
    "--novel-chars-per-line": String(normalized.charsPerLine),
    "--novel-lines-per-page": String(normalized.linesPerPage),
    "--novel-writing-mode":
      normalized.direction === "vertical" ? "vertical-rl" : "horizontal-tb",
    "--novel-ruby-position": normalized.direction === "vertical" ? "over right" : "over",
    "--novel-page-shadow": normalized.pageView ? LAYOUT_PAGE_SHADOW : "none",
  };
}

/** DB 保存用の JSON 文字列 */
export function serializeLayout(layout: WorkLayout): string {
  const normalized = normalizeLayout(layout);
  return JSON.stringify({ version: LAYOUT_VERSION, ...normalized });
}

/** DB から読んだ JSON 文字列を WorkLayout にする。壊れていても既定値で返す */
export function parseLayoutJson(raw: string | null | undefined): WorkLayout {
  if (typeof raw !== "string" || raw.trim() === "") return createDefaultLayout();
  try {
    return normalizeLayout(JSON.parse(raw));
  } catch {
    return createDefaultLayout();
  }
}
