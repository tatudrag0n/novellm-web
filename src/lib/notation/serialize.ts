import type { NotationBlock, NotationStyle } from "./types";

/**
 * 送信先サイトに貼り付けるための記法テキストへ変換する。
 *
 * - ルビ: `|基底《ルビ》`(なろうは基底が漢字/カタカナだけなら `|` を省略できる)
 * - 圏点: `《《圏点》》`
 * - 本文中の `｜` `《` は `｜` でエスケープする
 * - 段落は改行で連結する(空の段落は空行になる)
 */
export function serializeNotation(blocks: NotationBlock[], style: NotationStyle = "narou"): string {
  return blocks.map((block) => blockToNotation(block, style)).join("\n");
}

/** なろうの自動ルビが効く基底(漢字・カタカナ・々〆のみ)。 */
const AUTO_RUBY_BASE =
  /^[\u3005\u3006\u30A0-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF65-\uFF9F]+$/;

const RUBY_BASE_CHAR =
  /[\u3005\u3006\u30A0-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF65-\uFF9F]/;

/** 本文中の記号をエスケープする(`｜《` で `《` をそのまま出力させる)。 */
function escapeNotation(text: string): string {
  return text
    .replace(/\|/g, "||")
    .replace(/｜/g, "｜｜")
    .replace(/《/g, "｜《");
}

function endsWithRubyBase(text: string): boolean {
  if (text === "") return false;
  const chars = Array.from(text);
  return RUBY_BASE_CHAR.test(chars[chars.length - 1] ?? "");
}

function blockToNotation(block: NotationBlock, style: NotationStyle): string {
  let line = "";
  for (const segment of block) {
    if (segment.text === "") continue;
    if (segment.ruby) {
      const base = escapeNotation(segment.text);
      const ruby = escapeNotation(segment.ruby);
      // なろうは直前が漢字/カタカナでなければ `|` を省略した自動ルビを使える。
      const autoRuby =
        style === "narou" && AUTO_RUBY_BASE.test(segment.text) && !endsWithRubyBase(line);
      let notation = autoRuby ? `${base}《${ruby}》` : `|${base}《${ruby}》`;
      if (segment.emph) notation = `《《${notation}》》`;
      line += notation;
      continue;
    }
    let notation = escapeNotation(segment.text);
    if (segment.emph) notation = `《《${notation}》》`;
    line += notation;
  }
  return line;
}

/** ProseMirror / tiptap の mark 定義。 */
export interface PmMarkJson {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface PmTextNodeJson {
  type: "text";
  text: string;
  marks?: PmMarkJson[];
}

export interface PmParagraphJson {
  type: "paragraph";
  content?: PmTextNodeJson[];
}

export interface PmDocJson {
  type: "doc";
  content: PmParagraphJson[];
}

/**
 * 解析結果を tiptap(ProseMirror)の doc JSON へ変換する。
 * 貼付取り込みで `editor.commands.setContent(segmentsToPmJson(blocks))` として使う。
 *
 * mark 名と属性はエディタ拡張(src/components/editor/extensions/ruby.ts / emph.ts)に合わせる:
 * - ルビ: `{ type: "ruby", attrs: { text: 読み } }`
 * - 圏点: `{ type: "emph", attrs: { style: "dot" } }`
 */
export function segmentsToPmJson(blocks: NotationBlock[]): PmDocJson {
  return {
    type: "doc",
    content: blocks.map((block) => {
      const content: PmTextNodeJson[] = [];
      for (const segment of block) {
        if (segment.text === "") continue;
        const marks: PmMarkJson[] = [];
        if (segment.ruby) marks.push({ type: "ruby", attrs: { text: segment.ruby } });
        if (segment.emph) marks.push({ type: "emph", attrs: { style: "dot" } });
        const node: PmTextNodeJson = { type: "text", text: segment.text };
        if (marks.length > 0) node.marks = marks;
        content.push(node);
      }
      return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
    }),
  };
}

/** 1段落分だけ記法へ変換する。 */
export function serializeNotationBlock(block: NotationBlock, style: NotationStyle = "narou"): string {
  return blockToNotation(block, style);
}
