/**
 * ルビ/圏点の自動付与。
 *
 * `annotateSegments` は純関数で、入力セグメント列を保ったまま
 * 辞書（最長一致）・対象文字種・最大長・自動圏点語を適用する。
 * 既存の ruby は尊重し、上書きしない。
 */
import type {
  AnnotatedSegment,
  RubyPreset,
  RubyRuleEntry,
  RubyRules,
  RubyStyle,
} from "./types";
import { DEFAULT_MAX_RUBY_LENGTH, normalizeRubyRules } from "./types";

const KANJI_PATTERN = /[\u3005\u3006\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff5f]/;
const KATAKANA_PATTERN = /[\u30a0-\u30ff\u31f0-\u31ff\uff66-\uff9f]/;
const LATIN_PATTERN = /[A-Za-z]/;

/** その語が rubyStyle の対象文字種を含むか */
export function matchesRubyStyle(surface: string, style: RubyStyle): boolean {
  if (surface === "") return false;
  switch (style) {
    case "kanji":
      return KANJI_PATTERN.test(surface);
    case "katakana":
      return KATAKANA_PATTERN.test(surface);
    case "latin":
      return LATIN_PATTERN.test(surface);
    case "all":
      return true;
  }
}

/** 長い順（同じ長さは辞書順）に並べる。最長一致のため */
function sortByLengthDesc(keys: string[]): string[] {
  return [...keys].sort((a, b) => (b.length !== a.length ? b.length - a.length : a < b ? -1 : 1));
}

/**
 * 辞書をまとめる。extraTerms（作品の世界観用語・人物名など）が同じ表記なら優先する。
 * ルビが空、または表記と同一のものは無意味なので捨てる。
 */
export function mergeDictionary(
  dictionary: RubyRuleEntry[],
  extraTerms: RubyRuleEntry[] = [],
): Map<string, string> {
  const merged = new Map<string, string>();
  const put = (entry: RubyRuleEntry | null | undefined): void => {
    if (!entry) return;
    if (typeof entry.surface !== "string" || typeof entry.ruby !== "string") return;
    const surface = entry.surface.trim();
    const ruby = entry.ruby.trim();
    if (surface === "" || ruby === "" || surface === ruby) return;
    merged.set(surface, ruby);
  };
  for (const entry of dictionary) put(entry);
  // extraTerms は後から上書きする
  for (const entry of extraTerms) put(entry);
  return merged;
}

interface KeyedPiece {
  text: string;
  /** 一致したキー。null は非一致 */
  key: string | null;
}

/**
 * テキストをキー（辞書表記）で最長一致分割する。
 * keys は length 降順に並べておくこと。
 */
function splitByKeys(
  text: string,
  keys: string[],
  accept: (key: string) => boolean,
): KeyedPiece[] {
  if (keys.length === 0 || text === "") return [{ text, key: null }];

  const pieces: KeyedPiece[] = [];
  let buffer = "";
  let i = 0;
  while (i < text.length) {
    let matched: string | null = null;
    for (const key of keys) {
      if (key.length === 0 || key.length > text.length - i) continue;
      if (!text.startsWith(key, i)) continue;
      if (!accept(key)) continue;
      matched = key;
      break;
    }
    if (matched !== null) {
      if (buffer !== "") {
        pieces.push({ text: buffer, key: null });
        buffer = "";
      }
      pieces.push({ text: matched, key: matched });
      i += matched.length;
    } else {
      buffer += text.charAt(i);
      i += 1;
    }
  }
  if (buffer !== "") pieces.push({ text: buffer, key: null });
  return pieces;
}

/**
 * セグメント列にルビと圏点を自動付与する（純関数）。
 *
 * - dictionary（preset.rules.dictionary + extraTerms）を最長一致で適用
 * - preset.rubyStyle に合わない語、maxRubyLength を超える語にはルビを振らない
 * - 既に ruby を持つセグメントはそのまま尊重する
 * - emphWords に一致した箇所へ emph を付ける（emphStyle === "none" のときは付けない）
 *
 * 英語→カタカナの自動変換は本関数では行わない。`rubyStyle: "latin"` を自動化したい
 * 場合は、呼び出し側で `src/lib/text/katakana.ts` の変換結果を extraTerms として渡す:
 *
 * ```ts
 * const latinTerms = [...text.matchAll(/[A-Za-z]+/g)].map((m) => ({
 *   surface: m[0],
 *   ruby: englishToKatakana(m[0]),
 * }));
 * annotateSegments(segments, preset, [...collectWorkTerms(workId, userId), ...latinTerms]);
 * ```
 */
export function annotateSegments(
  segments: AnnotatedSegment[],
  preset: RubyPreset,
  extraTerms: RubyRuleEntry[] = [],
): AnnotatedSegment[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];

  const rules: RubyRules = normalizeRubyRules(preset?.rules);
  const maxRubyLength = rules.maxRubyLength || DEFAULT_MAX_RUBY_LENGTH;
  const style: RubyStyle = preset?.rubyStyle ?? "kanji";
  const applyEmph = preset?.emphStyle !== "none";

  const dictionary = mergeDictionary(rules.dictionary, extraTerms);
  const dictionaryKeys = sortByLengthDesc([...dictionary.keys()]);
  const emphWords = applyEmph ? rules.emphWords : [];
  const emphKeys = sortByLengthDesc([...new Set(emphWords)]);
  const emphSet = new Set(emphKeys);

  const acceptRuby = (surface: string): boolean => {
    if (surface.length > maxRubyLength) return false;
    return matchesRubyStyle(surface, style);
  };

  const out: AnnotatedSegment[] = [];

  for (const segment of segments) {
    if (!segment || typeof segment.text !== "string") continue;

    // 空セグメントはそのまま残す（位置情報を落とさない）
    if (segment.text === "") {
      out.push({ ...segment });
      continue;
    }

    // 既存のルビは尊重する
    if (typeof segment.ruby === "string" && segment.ruby !== "") {
      out.push({ ...segment });
      continue;
    }

    const rubyPieces = splitByKeys(segment.text, dictionaryKeys, acceptRuby);

    for (const piece of rubyPieces) {
      if (piece.key !== null) {
        const ruby = dictionary.get(piece.key) ?? "";
        const annotated: AnnotatedSegment = { text: piece.text };
        if (ruby !== "") annotated.ruby = ruby;
        if (applyEmph && emphSet.has(piece.text)) annotated.emph = true;
        if (segment.emph) annotated.emph = true;
        out.push(annotated);
        continue;
      }

      const plainPieces: KeyedPiece[] =
        emphKeys.length > 0
          ? splitByKeys(piece.text, emphKeys, () => true)
          : [{ text: piece.text, key: null }];

      for (const plain of plainPieces) {
        const annotated: AnnotatedSegment = { text: plain.text };
        if (applyEmph && plain.key !== null) annotated.emph = true;
        if (segment.emph) annotated.emph = true;
        out.push(annotated);
      }
    }
  }

  return out;
}

/** 単一テキストを手早く注釈する糖衣 */
export function annotateText(
  text: string,
  preset: RubyPreset,
  extraTerms: RubyRuleEntry[] = [],
): AnnotatedSegment[] {
  return annotateSegments([{ text }], preset, extraTerms);
}

/** 注釈結果から本文だけを取り出す（ルビ・圏点を落とした確認用） */
export function segmentsToPlainText(segments: AnnotatedSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}
