import type { NotationStyle } from "./types";

/** 明示ルビ `|基底《ルビ》`（全角の `｜` も可） */
const EXPLICIT_RUBY = /[|｜][^\s|｜《》\n]{1,60}《[^》\n]{1,60}》/;
/** 圏点 `《《強調》》` */
const EMPH = /《《[^》\n]{1,80}》》/;
/** なろうの自動ルビ `漢字《かんじ》` */
const NAROU_AUTO_RUBY = /[\u4e00-\u9fff々〆ヵヶ]{1,20}《[ぁ-んァ-ヶー]{1,20}》/;

/**
 * 貼り付けたテキストを投稿サイト記法として解釈すべきか判定する。
 *
 * 誤変換を避けるため、`|` 付きの明示ルビ・`《《》》` の圏点・
 * なろうの自動ルビ（漢字＋カタカナ読み）だけを記法とみなす。
 * 単なる `《》`（かぎ括弧としての利用）では変換しない。
 */
export function looksLikeNotation(text: string, style: NotationStyle = "narou"): boolean {
  if (typeof text !== "string" || text === "") return false;
  if (EXPLICIT_RUBY.test(text)) return true;
  if (EMPH.test(text)) return true;
  if (style === "narou" && NAROU_AUTO_RUBY.test(text)) return true;
  return false;
}
