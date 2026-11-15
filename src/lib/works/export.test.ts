import { describe, expect, it } from "vitest";
import {
  docJsonToKakuyomu,
  docJsonToMarkdown,
  docJsonToNarou,
  docJsonToNarouWithEmph,
  docJsonToPlain,
} from "./export";

const doc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "漢字", marks: [{ type: "ruby", attrs: { text: "かんじ" } }] },
        { type: "text", text: "と" },
        { type: "text", text: "強調", marks: [{ type: "emph" }] },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "二段落目" }] },
  ],
};

describe("export", () => {
  it("Markdown はルビ・圏点をインライン HTML で保持する", () => {
    const md = docJsonToMarkdown(JSON.stringify(doc), "第一章");
    expect(md).toBe(
      '# 第一章\n\n<ruby>漢字<rt>かんじ</rt></ruby>と<span class="emph">強調</span>\n\n二段落目\n',
    );
  });

  it("平文はルビを括弧で表す", () => {
    const text = docJsonToPlain(JSON.stringify(doc), "第一章");
    expect(text).toBe("第一章\n\n漢字(かんじ)と強調\n二段落目\n");
  });

  it("なろう記法は |基底《ルビ》", () => {
    const narou = docJsonToNarou(JSON.stringify(doc));
    expect(narou).toBe("|漢字《かんじ》と強調\n二段落目\n");
  });

  it("なろう記法(圏点あり)は圏点を 《《…》》 で残す", () => {
    expect(docJsonToNarouWithEmph(JSON.stringify(doc))).toBe(
      "|漢字《かんじ》と《《強調》》\n二段落目\n",
    );
  });

  it("カクヨム記法もルビと圏点を保持する", () => {
    expect(docJsonToKakuyomu(JSON.stringify(doc))).toBe(
      "|漢字《かんじ》と《《強調》》\n二段落目\n",
    );
  });

  it("ルビと圏点が同じテキストに付いても解析可能な記法で出す", () => {
    const withBoth = {
      type: "doc",
      content: [
        {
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
        },
      ],
    };
    expect(docJsonToKakuyomu(JSON.stringify(withBoth))).toBe(
      "《《|漢字《かんじ》》》\n",
    );
  });

  it("空の段落は空行として書き出す", () => {
    const withEmpty = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "前" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "後" }] },
      ],
    };
    expect(docJsonToNarou(JSON.stringify(withEmpty))).toBe("前\n\n後\n");
  });
});
