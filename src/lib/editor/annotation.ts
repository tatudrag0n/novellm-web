import type { NotationSegment } from "@/lib/notation/types";

/** 選択範囲内のテキストノード1つ分(文字オフセットと絶対位置の対応) */
export interface SelectionTextNode {
  /** 選択範囲の先頭からの文字オフセット(開始) */
  charStart: number;
  /** 文字オフセット(終了・排他) */
  charEnd: number;
  /** 文書内の絶対位置(開始) */
  absFrom: number;
  /** 文書内の絶対位置(終了・排他) */
  absTo: number;
}

/** ルビ/圏点を付ける範囲(文書の絶対位置) */
export interface AnnotatedRange {
  absFrom: number;
  absTo: number;
  ruby?: string;
  emph?: boolean;
}

/**
 * 自動付与の結果(文字オフセットのセグメント)を、選択範囲内の各テキストノードの
 * 絶対位置へ割り当てる。ノード境界をまたぐセグメントは複数の範囲に分割される。
 *
 * 文字数の合計が一致しない場合(処理中に選択範囲が変わった等)は空配列を返し、
 * 呼び出し側が誤った位置へ mark を付けないようにする。
 */
export function mapAnnotatedRanges(
  annotated: NotationSegment[],
  nodes: SelectionTextNode[],
): AnnotatedRange[] {
  if (nodes.length === 0) return [];
  const annotatedLength = annotated.reduce((total, segment) => total + segment.text.length, 0);
  const availableLength = nodes[nodes.length - 1].charEnd;
  if (annotatedLength !== availableLength) return [];

  const ranges: AnnotatedRange[] = [];
  let cursor = 0;
  for (const segment of annotated) {
    const startChar = cursor;
    const endChar = cursor + segment.text.length;
    cursor = endChar;
    if ((!segment.ruby && !segment.emph) || endChar <= startChar) continue;
    for (const node of nodes) {
      const a = Math.max(startChar, node.charStart);
      const b = Math.min(endChar, node.charEnd);
      if (b <= a) continue;
      const absFrom = node.absFrom + (a - node.charStart);
      const absTo = node.absFrom + (b - node.charStart);
      if (absTo <= absFrom) continue;
      ranges.push({ absFrom, absTo, ruby: segment.ruby, emph: segment.emph });
    }
  }
  return ranges;
}
