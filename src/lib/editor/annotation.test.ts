import { describe, expect, it } from "vitest";
import { mapAnnotatedRanges, type SelectionTextNode } from "./annotation";

/** 段落内テキスト「あいうえお」を 2 ノードに分けた例(絶対位置は段落開始が 2) */
const NODES: SelectionTextNode[] = [
  { charStart: 0, charEnd: 3, absFrom: 2, absTo: 5 },
  { charStart: 3, charEnd: 5, absFrom: 5, absTo: 7 },
];

describe("mapAnnotatedRanges", () => {
  it("1ノード内に収まるルビを絶対位置へ変換する", () => {
    const ranges = mapAnnotatedRanges(
      [{ text: "あい", ruby: "アイ" }, { text: "うえお" }],
      NODES,
    );
    expect(ranges).toEqual([{ absFrom: 2, absTo: 4, ruby: "アイ", emph: undefined }]);
  });

  it("ノード境界をまたぐセグメントを分割する", () => {
    const ranges = mapAnnotatedRanges(
      [{ text: "あ" }, { text: "いうえ", ruby: "イウエ" }, { text: "お" }],
      NODES,
    );
    expect(ranges).toEqual([
      { absFrom: 3, absTo: 5, ruby: "イウエ", emph: undefined },
      { absFrom: 5, absTo: 6, ruby: "イウエ", emph: undefined },
    ]);
  });

  it("圏点だけのセグメントも変換する", () => {
    const ranges = mapAnnotatedRanges(
      [{ text: "あいう", emph: true }, { text: "えお" }],
      NODES,
    );
    expect(ranges).toEqual([{ absFrom: 2, absTo: 5, ruby: undefined, emph: true }]);
  });

  it("ルビと圏点が同一範囲にあれば両方返す", () => {
    const ranges = mapAnnotatedRanges(
      [{ text: "あい", ruby: "アイ", emph: true }, { text: "うえお" }],
      NODES,
    );
    expect(ranges).toEqual([{ absFrom: 2, absTo: 4, ruby: "アイ", emph: true }]);
  });

  it("装飾のないセグメントは範囲を返さない", () => {
    expect(mapAnnotatedRanges([{ text: "あいうえお" }], NODES)).toEqual([]);
  });

  it("文字数が一致しない場合は空配列(選択範囲が変わった扱い)", () => {
    expect(mapAnnotatedRanges([{ text: "あい", ruby: "アイ" }], NODES)).toEqual([]);
  });

  it("ノードが空なら空配列", () => {
    expect(mapAnnotatedRanges([{ text: "あ", ruby: "ア" }], [])).toEqual([]);
  });
});
