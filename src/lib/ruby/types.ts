/**
 * ルビ/圏点プリセットの型と既定値。
 *
 * このファイルはクライアントコンポーネントからも import するため、
 * サーバー専用モジュール（db など）に依存させないこと。
 */

/** ルビを振る対象の文字種 */
export type RubyStyle = "kanji" | "katakana" | "latin" | "all";

/** 圏点（傍点）のスタイル */
export type EmphStyle = "dot" | "circle" | "open" | "none";

/** 辞書の1項目。surface（表記）に ruby（読み）を振る */
export interface RubyRuleEntry {
  surface: string;
  ruby: string;
}

/** プリセットが持つ付与ルール */
export interface RubyRules {
  /** 明示的な語彙辞書。最長一致で適用する */
  dictionary: RubyRuleEntry[];
  /** 自動で圏点を振る語 */
  emphWords: string[];
  /** これを超える長さの基底にはルビを振らない */
  maxRubyLength: number;
}

/** ルビ/圏点プリセット */
export interface RubyPreset {
  id: string;
  /** null なら全作品共通、値があればその作品専用 */
  workId: string | null;
  name: string;
  rubyStyle: RubyStyle;
  emphStyle: EmphStyle;
  rules: RubyRules;
}

/**
 * ルビ/圏点の付与対象になるテキスト片。
 * `src/lib/notation/types.ts` の `NotationSegment` と構造互換（意図的に import しない）。
 */
export interface AnnotatedSegment {
  text: string;
  ruby?: string;
  emph?: boolean;
}

/** プリセット作成/更新時の入力（id と rules の既定値は呼び出し側で補う） */
export interface RubyPresetInput {
  name: string;
  workId?: string | null;
  rubyStyle: RubyStyle;
  emphStyle: EmphStyle;
  rules?: Partial<RubyRules>;
}

export const RUBY_STYLES: RubyStyle[] = ["kanji", "katakana", "latin", "all"];
export const EMPH_STYLES: EmphStyle[] = ["dot", "circle", "open", "none"];

export const RUBY_STYLE_LABELS: Record<RubyStyle, string> = {
  kanji: "漢字のみ",
  katakana: "カタカナのみ",
  latin: "英字のみ",
  all: "すべて",
};

export const RUBY_STYLE_HINTS: Record<RubyStyle, string> = {
  kanji: "漢字を含む語にだけルビを振ります（日本語小説の標準）",
  katakana: "カタカナを含む語にだけルビを振ります",
  latin: "英字を含む語にだけルビを振ります",
  all: "文字種を問わず辞書に一致した語へルビを振ります",
};

export const EMPH_STYLE_LABELS: Record<EmphStyle, string> = {
  dot: "ゴマ点（﹅）",
  circle: "丸点（○）",
  open: "白抜き（﹆）",
  none: "圏点なし",
};

export const EMPH_STYLE_CSS: Record<EmphStyle, string> = {
  dot: "filled dot",
  circle: "open dot",
  open: "sesame",
  none: "none",
};

export const DEFAULT_MAX_RUBY_LENGTH = 8;

export const DEFAULT_RUBY_RULES: RubyRules = {
  dictionary: [],
  emphWords: [],
  maxRubyLength: DEFAULT_MAX_RUBY_LENGTH,
};

/** 既定プリセットのテンプレート（id はシード時に採番する） */
export interface RubyPresetTemplate {
  key: string;
  name: string;
  rubyStyle: RubyStyle;
  emphStyle: EmphStyle;
  isDefault: boolean;
  rules: RubyRules;
}

/**
 * 初期プリセット。
 * 英語→カタカナの変換ロジックは `src/lib/text/katakana.ts`（別タスク）が持つので、
 * ここでは「英字を対象にする」判定と辞書だけを定義する。
 */
export const DEFAULT_PRESET_TEMPLATES: RubyPresetTemplate[] = [
  {
    key: "standard",
    name: "標準",
    rubyStyle: "kanji",
    emphStyle: "dot",
    isDefault: true,
    rules: {
      dictionary: [
        { surface: "今日", ruby: "きょう" },
        { surface: "明日", ruby: "あした" },
        { surface: "昨日", ruby: "きのう" },
        { surface: "一人", ruby: "ひとり" },
        { surface: "二人", ruby: "ふたり" },
        { surface: "大人", ruby: "おとな" },
        { surface: "子供", ruby: "こども" },
        { surface: "景色", ruby: "けしき" },
      ],
      emphWords: [],
      maxRubyLength: DEFAULT_MAX_RUBY_LENGTH,
    },
  },
  {
    key: "narou",
    name: "なろう向け（漢字のみルビ＋ゴマ点）",
    rubyStyle: "kanji",
    emphStyle: "dot",
    isDefault: false,
    rules: {
      dictionary: [
        { surface: "今日", ruby: "きょう" },
        { surface: "明日", ruby: "あした" },
        { surface: "昨日", ruby: "きのう" },
        { surface: "一人", ruby: "ひとり" },
        { surface: "二人", ruby: "ふたり" },
        { surface: "大人", ruby: "おとな" },
        { surface: "子供", ruby: "こども" },
      ],
      emphWords: ["しかし", "だが", "まさか", "絶対", "決して"],
      maxRubyLength: 6,
    },
  },
  {
    key: "kakuyomu",
    name: "カクヨム向け（明示ルビのみ）",
    rubyStyle: "kanji",
    emphStyle: "none",
    isDefault: false,
    rules: {
      dictionary: [],
      emphWords: [],
      maxRubyLength: 12,
    },
  },
  {
    key: "latin-katakana",
    name: "英語カタカナルビ（英字にカタカナ）",
    rubyStyle: "latin",
    emphStyle: "none",
    isDefault: false,
    rules: {
      // 英字→カタカナの自動変換は src/lib/text/katakana.ts 側の担当。
      // ここには「読みが確定している語」だけを入れておく。
      dictionary: [
        { surface: "AI", ruby: "エーアイ" },
        { surface: "HP", ruby: "ヒットポイント" },
        { surface: "MP", ruby: "マジックポイント" },
        { surface: "NPC", ruby: "エヌピーシー" },
        { surface: "PC", ruby: "ピーシー" },
      ],
      emphWords: [],
      maxRubyLength: 24,
    },
  },
];

/** 未知の値が来ても安全な既定値に寄せる */
export function normalizeRubyRules(input?: Partial<RubyRules> | null): RubyRules {
  const dictionary = Array.isArray(input?.dictionary) ? input.dictionary : [];
  const emphWords = Array.isArray(input?.emphWords) ? input.emphWords : [];
  const rawMax = input?.maxRubyLength;
  const maxRubyLength =
    typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax >= 1
      ? Math.min(Math.floor(rawMax), 200)
      : DEFAULT_MAX_RUBY_LENGTH;

  const seen = new Set<string>();
  const cleanDictionary: RubyRuleEntry[] = [];
  for (const entry of dictionary) {
    if (!entry || typeof entry.surface !== "string" || typeof entry.ruby !== "string") continue;
    const surface = entry.surface.trim();
    const ruby = entry.ruby.trim();
    if (surface === "" || ruby === "" || seen.has(surface)) continue;
    seen.add(surface);
    cleanDictionary.push({ surface, ruby });
  }

  const cleanEmphWords: string[] = [];
  const emphSeen = new Set<string>();
  for (const word of emphWords) {
    if (typeof word !== "string") continue;
    const trimmed = word.trim();
    if (trimmed === "" || emphSeen.has(trimmed)) continue;
    emphSeen.add(trimmed);
    cleanEmphWords.push(trimmed);
  }

  return { dictionary: cleanDictionary, emphWords: cleanEmphWords, maxRubyLength };
}

/** rulesJson 列を RubyRules に戻す。壊れていても例外を投げない */
export function parseRubyRules(json: string | null | undefined): RubyRules {
  if (!json) return { ...DEFAULT_RUBY_RULES, dictionary: [], emphWords: [] };
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") return normalizeRubyRules(null);
    return normalizeRubyRules(parsed as Partial<RubyRules>);
  } catch {
    return normalizeRubyRules(null);
  }
}

/** RubyRules を rulesJson 列に保存できる文字列にする */
export function serializeRubyRules(rules: Partial<RubyRules> | null | undefined): string {
  return JSON.stringify(normalizeRubyRules(rules));
}

/** 1件分のプリセットを複製する（管理画面の「複製」用） */
export function cloneRubyPreset(preset: RubyPreset, name: string): RubyPreset {
  return {
    ...preset,
    id: "",
    name,
    rules: {
      dictionary: [...preset.rules.dictionary],
      emphWords: [...preset.rules.emphWords],
      maxRubyLength: preset.rules.maxRubyLength,
    },
  };
}

/** 空のプリセット（新規作成フォームの初期値） */
export function createEmptyPreset(workId: string | null): RubyPreset {
  return {
    id: "",
    workId,
    name: "",
    rubyStyle: "kanji",
    emphStyle: "dot",
    rules: { dictionary: [], emphWords: [], maxRubyLength: DEFAULT_MAX_RUBY_LENGTH },
  };
}
