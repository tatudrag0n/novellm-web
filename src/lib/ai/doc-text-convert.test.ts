import { describe, expect, it } from "vitest";
import { docToPlainText, type PMNode } from "@/lib/docText";
import { appendTextToDocJson, plainTextToDocJson } from "./doc-text-convert";

describe("plainTextToDocJson", () => {
  it("1 行を 1 段落にして往復できる", () => {
    const json = plainTextToDocJson("一行目\n二行目");
    const doc = JSON.parse(json) as PMNode;
    expect(doc.type).toBe("doc");
    expect(docToPlainText(doc)).toBe("一行目\n二行目");
  });

  it("空行は空段落として保持する", () => {
    const doc = JSON.parse(plainTextToDocJson("前\n\n後")) as PMNode;
    expect(doc.content).toHaveLength(3);
    expect(docToPlainText(doc)).toBe("前\n\n後");
  });

  it("空文字は空段落 1 つになる", () => {
    const doc = JSON.parse(plainTextToDocJson("")) as PMNode;
    expect(doc.content).toEqual([{ type: "paragraph" }]);
  });
});

describe("appendTextToDocJson", () => {
  it("既存の段落の後ろへ追加する", () => {
    const base = plainTextToDocJson("既存");
    const merged = JSON.parse(appendTextToDocJson(base, "追加")) as PMNode;
    expect(docToPlainText(merged)).toBe("既存\n追加");
  });

  it("壊れた doc JSON はエラーにする", () => {
    expect(() => appendTextToDocJson("{broken", "x")).toThrow();
  });
});
