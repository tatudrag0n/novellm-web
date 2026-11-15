/**
 * カクヨム記法・なろう記法の共通表現。
 *
 * 段落(NotationBlock)を、ルビ・圏点付きの断片(NotationSegment)の配列で表す。
 * `text` は基底文字列で、`ruby` があればその読み、`emph` が true なら圏点が付く。
 * ルビと圏点は同時に付与できる(例: 《《漢字《かんじ》》》)。
 */
export interface NotationSegment {
  text: string;
  ruby?: string;
  emph?: boolean;
}

/** 段落。空配列は空行(空段落)を表す。 */
export type NotationBlock = NotationSegment[];

/**
 * 記法の流儀。
 * - "narou": なろう。`漢字《かんじ》` のような `|` なし自動ルビを解釈する。
 * - "kakuyomu": カクヨム。ルビは `|基底《ルビ》` と明示したものだけを解釈する。
 */
export type NotationStyle = "narou" | "kakuyomu";
