/**
 * 作品ごとの組版(レイアウト)設定。
 *
 * 保存先は既存の setting_documents テーブル(kind 列は無い)を使い、
 * sourceName = "__layout__" を判別子にして body に JSON を格納する。
 * 詳細は src/lib/layout/repository.ts を参照。
 */

export const LAYOUT_DIRECTIONS = ["horizontal", "vertical"] as const;
export type LayoutDirection = (typeof LAYOUT_DIRECTIONS)[number];

export const LAYOUT_FONT_FAMILIES = ["serif", "sans", "round", "mono"] as const;
export type LayoutFontFamily = (typeof LAYOUT_FONT_FAMILIES)[number];

/** 紙面の配色。default はサイトテーマに従う */
export const LAYOUT_THEMES = ["default", "paper", "sepia", "night"] as const;
export type LayoutTheme = (typeof LAYOUT_THEMES)[number];

/** テーマごとの背景色 / 文字色。default はエディタ既定色を使う */
export const LAYOUT_THEME_COLORS: Readonly<Record<LayoutTheme, { bg: string; fg: string }>> = {
  default: { bg: "transparent", fg: "var(--editor-text)" },
  paper: { bg: "#faf7f0", fg: "#26221c" },
  sepia: { bg: "#f1e6cb", fg: "#433422" },
  night: { bg: "#101216", fg: "#d7dae0" },
};

/** 段組。1段=通常、2段=雑誌の段組み風 */
export type LayoutColumns = 1 | 2;

export interface WorkLayout {
  /** 縦書き / 横書き */
  direction: LayoutDirection;
  /** 明朝(serif) / ゴシック(sans) / 丸ゴシック(round) / 等幅(mono) */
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
  /** 段組の間隔(em)。columns が 2 のときだけ効く */
  columnGap: number;
  /** 1行の文字数 */
  charsPerLine: number;
  /** 1ページの行数 */
  linesPerPage: number;
  /** 段落の間隔(em) */
  paragraphSpacing: number;
  /** 段落頭の字下げ(em)。0 で字下げなし */
  indent: number;
  /** ルビの大きさ(本文に対する倍率) */
  rubyScale: number;
  /** 紙面の配色 */
  theme: LayoutTheme;
  /** ページビュー(紙面風の枠と影を出す) */
  pageView: boolean;
}

/** 数値項目の許容範囲。UI のスライダーもこの値を使う */
export const LAYOUT_LIMITS = {
  fontSize: { min: 10, max: 40, step: 1, unit: "px" },
  lineHeight: { min: 1, max: 3.5, step: 0.05, unit: "倍" },
  letterSpacing: { min: 0, max: 0.5, step: 0.01, unit: "em" },
  padding: { min: 0, max: 160, step: 4, unit: "px" },
  charsPerLine: { min: 10, max: 100, step: 1, unit: "字" },
  linesPerPage: { min: 5, max: 80, step: 1, unit: "行" },
  columnGap: { min: 1, max: 6, step: 0.25, unit: "em" },
  paragraphSpacing: { min: 0, max: 2, step: 0.05, unit: "em" },
  indent: { min: 0, max: 2, step: 0.25, unit: "em" },
  rubyScale: { min: 0.3, max: 0.8, step: 0.05, unit: "倍" },
} as const;

export type LayoutNumericKey = keyof typeof LAYOUT_LIMITS;

export const LAYOUT_FONT_STACKS: Readonly<Record<LayoutFontFamily, string>> = {
  serif: '"Yu Mincho", "YuMincho", "Noto Serif JP", serif',
  sans: '"Yu Gothic UI", "YuGothic", "Noto Sans JP", sans-serif',
  round: '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", "BIZ UDPGothic", sans-serif',
  mono: '"Noto Sans Mono CJK JP", "Osaka-Mono", "BIZ UDGothic", monospace',
};

/** ページビュー時の影。ダーク/ライトどちらでも輪郭が出るようにする */
export const LAYOUT_PAGE_SHADOW =
  "0 18px 48px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(127, 127, 127, 0.25)";

/** 既定のレイアウト。既存 .novel-editor の見た目(17px/2.1/明朝)に合わせてある */
export const DEFAULT_LAYOUT: WorkLayout = {
  direction: "horizontal",
  fontFamily: "serif",
  fontSize: 17,
  lineHeight: 2.1,
  letterSpacing: 0,
  padding: 32,
  columns: 1,
  columnGap: 2.5,
  charsPerLine: 40,
  linesPerPage: 26,
  paragraphSpacing: 0.35,
  indent: 0,
  rubyScale: 0.55,
  theme: "default",
  pageView: false,
};

/** パネルのプリセット。よく使う組み合わせを 1 押しで適用する */
export const LAYOUT_PRESETS: readonly { id: string; label: string; patch: Partial<WorkLayout> }[] = [
  { id: "default", label: "標準", patch: { ...DEFAULT_LAYOUT } },
  {
    id: "bunko",
    label: "文庫風(縦書き)",
    patch: {
      direction: "vertical",
      fontFamily: "serif",
      fontSize: 16,
      lineHeight: 1.9,
      letterSpacing: 0,
      padding: 24,
      columns: 1,
      charsPerLine: 42,
      linesPerPage: 18,
      paragraphSpacing: 0,
      indent: 1,
      theme: "paper",
      pageView: true,
    },
  },
  {
    id: "readable",
    label: "読みやすい横書き",
    patch: {
      direction: "horizontal",
      fontFamily: "sans",
      fontSize: 17,
      lineHeight: 1.9,
      letterSpacing: 0.02,
      padding: 32,
      columns: 1,
      charsPerLine: 45,
      linesPerPage: 26,
      paragraphSpacing: 0.6,
      indent: 0,
      theme: "default",
      pageView: false,
    },
  },
  {
    id: "large",
    label: "大文字・広々",
    patch: {
      direction: "horizontal",
      fontFamily: "serif",
      fontSize: 22,
      lineHeight: 2.2,
      letterSpacing: 0.02,
      padding: 40,
      columns: 1,
      charsPerLine: 30,
      linesPerPage: 20,
      paragraphSpacing: 0.8,
      indent: 0,
      theme: "default",
      pageView: false,
    },
  },
];

/** body に保存する JSON のスキーマ版。将来の移行用 */
export const LAYOUT_VERSION = 1;

const NUMERIC_DECIMALS: Record<LayoutNumericKey, number> = {
  fontSize: 0,
  lineHeight: 2,
  letterSpacing: 3,
  padding: 0,
  charsPerLine: 0,
  linesPerPage: 0,
  columnGap: 2,
  paragraphSpacing: 2,
  indent: 2,
  rubyScale: 2,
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
  return (LAYOUT_FONT_FAMILIES as readonly string[]).includes(value as string)
    ? (value as LayoutFontFamily)
    : DEFAULT_LAYOUT.fontFamily;
}

function normalizeTheme(value: unknown): LayoutTheme {
  return (LAYOUT_THEMES as readonly string[]).includes(value as string)
    ? (value as LayoutTheme)
    : DEFAULT_LAYOUT.theme;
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
    columnGap: clampNumeric("columnGap", source.columnGap),
    charsPerLine: clampNumeric("charsPerLine", source.charsPerLine),
    linesPerPage: clampNumeric("linesPerPage", source.linesPerPage),
    paragraphSpacing: clampNumeric("paragraphSpacing", source.paragraphSpacing),
    indent: clampNumeric("indent", source.indent),
    rubyScale: clampNumeric("rubyScale", source.rubyScale),
    theme: normalizeTheme(source.theme),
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
    "--novel-column-gap": normalized.columns === 2 ? `${formatNumber(normalized.columnGap)}em` : "0em",
    "--novel-paragraph-spacing": `${formatNumber(normalized.paragraphSpacing)}em`,
    "--novel-indent": `${formatNumber(normalized.indent)}em`,
    "--novel-ruby-scale": formatNumber(normalized.rubyScale),
    "--novel-bg": LAYOUT_THEME_COLORS[normalized.theme].bg,
    "--novel-fg": LAYOUT_THEME_COLORS[normalized.theme].fg,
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
