import { describe, expect, it } from "vitest";
import { parseNotation } from "./parse";
import { segmentsToPmJson, serializeNotation } from "./serialize";
import type { NotationBlock } from "./types";

describe("serializeNotation", () => {
  it("なろうは基底が漢字なら | を省いた自動ルビで書き出す", () => {
    expect(serializeNotation([[{ text: "漢字", ruby: "かんじ" }]], "narou")).toBe(
      "漢字《かんじ》",
    );
  });

  it("カクヨムは常に |基底《ルビ》 で書き出す", () => {
    expect(serializeNotation([[{ text: "漢字", ruby: "かんじ" }]], "kakuyomu")).toBe(
      "|漢字《かんじ》",
    );
  });

  it("漢字以外の基底は | を付けて書き出す", () => {
    expect(serializeNotation([[{ text: "かな", ruby: "kana" }]], "narou")).toBe(
      "|かな《kana》",
    );
  });

  it("圏点は 《《…》》 で書き出す", () => {
    expect(serializeNotation([[{ text: "強調", emph: true }]], "kakuyomu")).toBe(
      "《《強調》》",
    );
  });

  it("ルビと圏点が同時に付く断片は 《《漢字《かんじ》》》 になる", () => {
    expect(
      serializeNotation([[{ text: "漢字", ruby: "かんじ", emph: true }]], "narou"),
    ).toBe("《《漢字《かんじ》》》");
  });

  it("段落は改行で連結し、空段落は空行になる", () => {
    expect(serializeNotation([[{ text: "あ" }], [], [{ text: "い" }]], "narou")).toBe(
      "あ\n\nい",
    );
  });

  it("本文中の 《 は ｜ でエスケープする", () => {
    expect(serializeNotation([[{ text: "《》" }]], "narou")).toBe("｜《》");
  });

  it("本文中の ｜ は ｜｜ でエスケープする", () => {
    expect(serializeNotation([[{ text: "a｜b" }]], "narou")).toBe("a｜｜b");
  });

  it("直前が漢字で終わる場合は自動ルビを避けて | を付ける", () => {
    expect(
      serializeNotation(
        [[{ text: "今日" }, { text: "漢字", ruby: "かんじ" }]],
        "narou",
      ),
    ).toBe("今日|漢字《かんじ》");
  });

  it("直前がひらがなで終わるなら自動ルビを使ってよい", () => {
    expect(
      serializeNotation(
        [[{ text: "強い" }, { text: "漢字", ruby: "かんじ" }]],
        "narou",
      ),
    ).toBe("強い漢字《かんじ》");
  });
});

describe("往復変換", () => {
  const blocks: NotationBlock[] = [
    [{ text: "漢字", ruby: "かんじ" }, { text: "と" }, { text: "強調", emph: true }],
    [],
    [{ text: "本文《記号》と｜縦棒" }],
    [{ text: "ルビ", ruby: "るび", emph: true }],
  ];

  it("なろう: serialize → parse で元に戻る", () => {
    const text = serializeNotation(blocks, "narou");
    expect(parseNotation(text, "narou")).toEqual(blocks);
  });

  it("カクヨム: serialize → parse で元に戻る", () => {
    const text = serializeNotation(blocks, "kakuyomu");
    expect(text).toBe(
      "|漢字《かんじ》と《《強調》》\n\n本文｜《記号》と｜｜縦棒\n《《|ルビ《るび》》》",
    );
    expect(parseNotation(text, "kakuyomu")).toEqual(blocks);
  });
});

describe("segmentsToPmJson", () => {
  it("paragraph と text ノードに ruby / emph mark を付ける", () => {
    const json = segmentsToPmJson([
      [
        { text: "漢字", ruby: "かんじ" },
        { text: "と" },
        { text: "強調", emph: true },
      ],
      [],
    ]);
    expect(json).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "漢字", marks: [{ type: "ruby", attrs: { text: "かんじ" } }] },
            { type: "text", text: "と" },
            { type: "text", text: "強調", marks: [{ type: "emph", attrs: { style: "dot" } }] },
          ],
        },
        { type: "paragraph" },
      ],
    });
  });

  it("ルビと圏点が同時に付く場合は marks を2つ持つ", () => {
    const json = segmentsToPmJson([[{ text: "漢字", ruby: "かんじ", emph: true }]]);
    expect(json.content[0]).toEqual({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "漢字",
          marks: [
            { type: "ruby", attrs: { text: "かんじ" } },
            { type: "emph", attrs: { style: "dot" } },
          ],
        },
      ],
    });
  });

  it("空の断片は出力しない", () => {
    const json = segmentsToPmJson([[{ text: "" }, { text: "あ" }]]);
    expect(json.content[0]).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "あ" }],
    });
  });
});
