import { describe, expect, it } from "vitest";
import { parseNotation } from "./parse";

describe("parseNotation: 明示ルビ", () => {
  it("|基底《ルビ》 をルビとして解析する", () => {
    expect(parseNotation("|漢字《かんじ》")).toEqual([
      [{ text: "漢字", ruby: "かんじ" }],
    ]);
  });

  it("全角の ｜基底《ルビ》 も同じくルビになる", () => {
    expect(parseNotation("｜漢字《かんじ》")).toEqual([
      [{ text: "漢字", ruby: "かんじ" }],
    ]);
  });

  it("前後の地の文と連結し、同じ装飾の断片はまとめる", () => {
    expect(parseNotation("|漢字《かんじ》と強調")).toEqual([
      [{ text: "漢字", ruby: "かんじ" }, { text: "と強調" }],
    ]);
  });
});

describe("parseNotation: なろうの自動ルビ", () => {
  it("style=narou(既定)では 漢字《かんじ》 を自動ルビにする", () => {
    expect(parseNotation("漢字《かんじ》")).toEqual([
      [{ text: "漢字", ruby: "かんじ" }],
    ]);
  });

  it("カタカナ列の直後でも自動ルビになる", () => {
    expect(parseNotation("カタカナ《かたかな》")).toEqual([
      [{ text: "カタカナ", ruby: "かたかな" }],
    ]);
  });

  it("style=kakuyomu では 漢字《かんじ》 を素の文字列として扱う", () => {
    expect(parseNotation("漢字《かんじ》", "kakuyomu")).toEqual([
      [{ text: "漢字《かんじ》" }],
    ]);
  });

  it("直前がひらがなだけなら自動ルビにしない", () => {
    expect(parseNotation("私の《名前》")).toEqual([[{ text: "私の《名前》" }]]);
  });
});

describe("parseNotation: 圏点", () => {
  it("《《圏点》》 を強調として解析する", () => {
    expect(parseNotation("《《強調》》")).toEqual([
      [{ text: "強調", emph: true }],
    ]);
  });

  it("kakuyomu でも圏点を解析する", () => {
    expect(parseNotation("これは《《大事》》だ", "kakuyomu")).toEqual([
      [{ text: "これは" }, { text: "大事", emph: true }, { text: "だ" }],
    ]);
  });

  it("ルビと圏点を同時に付与できる", () => {
    expect(parseNotation("《《漢字《かんじ》》》")).toEqual([
      [{ text: "漢字", ruby: "かんじ", emph: true }],
    ]);
  });

  it("閉じの無い 《《 はそのままの文字列になる", () => {
    expect(parseNotation("《《強調")).toEqual([[{ text: "《《強調" }]]);
  });

  it("空の 《《》》 は圏点ではなく文字列になる", () => {
    expect(parseNotation("《《》》")).toEqual([[{ text: "《《》》" }]]);
  });
});

describe("parseNotation: エスケープ", () => {
  it("｜《》 で記号をそのまま出力する", () => {
    expect(parseNotation("｜《》")).toEqual([[{ text: "《》" }]]);
  });

  it("｜《《》》 は圏点にせず文字列として出力する", () => {
    expect(parseNotation("｜《《圏点》》")).toEqual([[{ text: "《《圏点》》" }]]);
  });

  it("｜｜ は縦棒1文字になる", () => {
    expect(parseNotation("｜｜")).toEqual([[{ text: "｜" }]]);
  });

  it("ルビと圏点が混在しても正しく並ぶ", () => {
    expect(parseNotation("|漢字《かんじ》と《《強調》》")).toEqual([
      [{ text: "漢字", ruby: "かんじ" }, { text: "と" }, { text: "強調", emph: true }],
    ]);
  });
});

describe("parseNotation: 段落", () => {
  it("改行で段落に分かれる", () => {
    expect(parseNotation("一行目\n二行目")).toEqual([
      [{ text: "一行目" }],
      [{ text: "二行目" }],
    ]);
  });

  it("空行は空の段落になる", () => {
    expect(parseNotation("一行目\n\n三行目")).toEqual([
      [{ text: "一行目" }],
      [],
      [{ text: "三行目" }],
    ]);
  });

  it("\\r\\n を正規化して解析する", () => {
    expect(parseNotation("あ\r\nい")).toEqual([[{ text: "あ" }], [{ text: "い" }]]);
  });

  it("末尾の改行は段落を増やさない", () => {
    expect(parseNotation("あ\n")).toEqual([[{ text: "あ" }]]);
  });

  it("空文字列は空配列になる", () => {
    expect(parseNotation("")).toEqual([]);
  });
});
