import { describe, expect, it } from "vitest";
import { docJsonToMarkdown, docJsonToNarou, docJsonToPlain } from "./export";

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
});
