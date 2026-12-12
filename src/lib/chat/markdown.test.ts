import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

describe("chat markdown", () => {
  it("見出し・箇条書き・番号付き・引用・水平線を分ける", () => {
    const blocks = parseMarkdown(
      ["## 方針", "", "- 一つ目", "- 二つ目", "", "1. 手順A", "2. 手順B", "", "> 引用文", "", "---", "", "本文です。"].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "list",
      "list",
      "quote",
      "hr",
      "paragraph",
    ]);
    const unordered = blocks[1];
    if (unordered.type !== "list") throw new Error("list expected");
    expect(unordered.ordered).toBe(false);
    expect(unordered.items).toHaveLength(2);
    const ordered = blocks[2];
    if (ordered.type !== "list") throw new Error("list expected");
    expect(ordered.ordered).toBe(true);
  });

  it("コードブロックは中身をそのまま保持する", () => {
    const blocks = parseMarkdown("```\nconst x = **1**;\n- not a list\n```");
    expect(blocks).toEqual([{ type: "code", text: "const x = **1**;\n- not a list" }]);
  });

  it("太字・斜体・インラインコード・リンクを解釈する", () => {
    const inline = parseInline("**重要**で*強調*、`code`、[リンク](https://example.com)");
    expect(inline.map((n) => n.type)).toEqual([
      "bold",
      "text",
      "italic",
      "text",
      "code",
      "text",
      "link",
    ]);
  });

  it("危険なリンク先や生HTMLはただのテキストとして残す", () => {
    const inline = parseInline("[x](javascript:alert(1)) <script>alert(1)</script>");
    expect(inline.every((n) => n.type === "text")).toBe(true);
  });

  it("段落内の改行は行として保持する", () => {
    const blocks = parseMarkdown("一行目\n二行目\n\n次の段落");
    expect(blocks).toHaveLength(2);
    const first = blocks[0];
    if (first.type !== "paragraph") throw new Error("paragraph expected");
    expect(first.lines).toHaveLength(2);
  });
});
