import type { NotationBlock, NotationSegment, NotationStyle } from "./types";

/** 直前の漢字/カタカナ列(自動ルビの基底候補)。 */
const RUBY_BASE_RUN =
  /[\u3005\u3006\u30A0-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF65-\uFF9F]+$/;

/** `《《` に対応する `》》` の開始位置を返す。見つからなければ -1。 */
function findEmphEnd(text: string, from: number): number {
  let depth = 1;
  let i = from;
  while (i < text.length) {
    if (text.startsWith("《《", i)) {
      depth += 1;
      i += 2;
      continue;
    }
    if (text.startsWith("》》", i)) {
      depth -= 1;
      if (depth === 0) return i;
      i += 2;
      continue;
    }
    // 圏点の内側にある `《…》`(ルビ)は読み飛ばす。
    if (text[i] === "《") {
      const close = text.indexOf("》", i + 1);
      i = close < 0 ? i + 1 : close + 1;
      continue;
    }
    i += 1;
  }
  return -1;
}

/** 行頭から続く漢字/カタカナ列を返す(直前の文字列の末尾から)。 */
function trailingRubyBase(buffer: string): string {
  const matched = RUBY_BASE_RUN.exec(buffer);
  return matched ? matched[0] : "";
}

/**
 * 1行を断片へ分解する。
 * - `|基底《ルビ》` / `｜基底《ルビ》` … 明示ルビ
 * - `《《圏点》》` … 圏点(ルビより優先して評価する)
 * - style === "narou" のときだけ `漢字《かんじ》` を自動ルビとして扱う
 * - `｜` はエスケープ(`｜《》` で `《》` をそのまま出力)
 */
function parseLine(line: string, style: NotationStyle, emph: boolean): NotationSegment[] {
  const segments: NotationSegment[] = [];
  let buffer = "";

  const append = (segment: NotationSegment): void => {
    if (segment.text === "") return;
    const last = segments[segments.length - 1];
    if (
      last &&
      (last.ruby ?? "") === (segment.ruby ?? "") &&
      Boolean(last.emph) === Boolean(segment.emph)
    ) {
      last.text += segment.text;
      return;
    }
    segments.push({
      text: segment.text,
      ruby: segment.ruby,
      emph: segment.emph || undefined,
    });
  };

  const flush = (): void => {
    if (buffer === "") return;
    append({ text: buffer });
    buffer = "";
  };

  let i = 0;
  while (i < line.length) {
    const char = line[i];

    // ---- 半角/全角の縦棒: エスケープと明示ルビ ----
    if (char === "|" || char === "｜") {
      const next = line[i + 1];

      // `｜｜` / `||` は記号そのもの
      if (next === char) {
        buffer += char;
        i += 2;
        continue;
      }

      // `｜《》` / `｜《《》》` は記法ではなく文字として出力する
      if (next === "《") {
        flush();
        if (line[i + 2] === "《") {
          const end = findEmphEnd(line, i + 3);
          if (end < 0) {
            append({ text: line.slice(i + 1) });
            i = line.length;
            continue;
          }
          append({ text: line.slice(i + 1, end + 2) });
          i = end + 2;
          continue;
        }
        const close = line.indexOf("》", i + 2);
        if (close < 0) {
          append({ text: line.slice(i + 1) });
          i = line.length;
          continue;
        }
        append({ text: line.slice(i + 1, close + 1) });
        i = close + 1;
        continue;
      }

      // `|基底《ルビ》`。基底に `》` が混ざるものはルビとみなさない。
      const open = line.indexOf("《", i + 1);
      if (open > i + 1 && line[open + 1] !== "《" && !line.slice(i + 1, open).includes("》")) {
        const close = line.indexOf("》", open + 1);
        if (close > open + 1) {
          flush();
          append({ text: line.slice(i + 1, open), ruby: line.slice(open + 1, close) });
          i = close + 1;
          continue;
        }
      }

      buffer += char;
      i += 1;
      continue;
    }

    // ---- 圏点 `《《…》》`(単独の `《` より先に評価する) ----
    if (char === "《" && line[i + 1] === "《") {
      const end = findEmphEnd(line, i + 2);
      if (end > i + 2) {
        flush();
        for (const segment of parseLine(line.slice(i + 2, end), style, true)) {
          append(segment);
        }
        i = end + 2;
        continue;
      }
      buffer += "《《";
      i += 2;
      continue;
    }

    // ---- なろうの自動ルビ `漢字《かんじ》`(kakuyomu では解釈しない) ----
    if (char === "《" && style === "narou") {
      const close = line.indexOf("》", i + 1);
      const base = trailingRubyBase(buffer);
      if (base !== "" && close > i + 1) {
        const before = buffer.slice(0, buffer.length - base.length);
        buffer = "";
        if (before !== "") append({ text: before });
        append({ text: base, ruby: line.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
      buffer += char;
      i += 1;
      continue;
    }

    buffer += char;
    i += 1;
  }

  flush();

  if (!emph) return segments;
  return segments.map((segment) => ({ ...segment, emph: true }));
}

/**
 * カクヨム記法・なろう記法のテキストを段落(ブロック)の配列へ解析する。
 *
 * - 1行 = 1段落。空行は空の段落になる。
 * - 改行コードは `\r\n` / `\r` / `\n` のいずれも受け付ける。
 * - 末尾の改行は段落を増やさない。
 *
 * @example
 * parseNotation("|漢字《かんじ》と《《強調》》") // => [[{text:"漢字",ruby:"かんじ"},{text:"と"},{text:"強調",emph:true}]]
 */
export function parseNotation(text: string, style: NotationStyle = "narou"): NotationBlock[] {
  const normalized = text.replace(/\r\n?/g, "\n");
  if (normalized === "") return [];
  const lines = normalized.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => (line === "" ? [] : parseLine(line, style, false)));
}

/** 記法テキストを1段落分だけ解析する(行内に改行が無いことを前提とする)。 */
export function parseNotationLine(line: string, style: NotationStyle = "narou"): NotationSegment[] {
  return line === "" ? [] : parseLine(line, style, false);
}
