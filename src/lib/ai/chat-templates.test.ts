import { describe, expect, it } from "vitest";
import { getChatPlaceholder, getChatTemplates } from "./chat-templates";

describe("getChatTemplates", () => {
  it("uses a real titled unit with a document for unit-specific suggestions", () => {
    const result = getChatTemplates([
      { kind: "volume", title: "第一巻", docExists: true },
      { kind: "episode", title: "下書き", docExists: false },
      { kind: "episode", title: "雨の日の約束", docExists: true },
    ]);

    expect(result.targetTitle).toBe("雨の日の約束");
    expect(result.templates.slice(0, 4).map((template) => template.text)).toEqual([
      "「雨の日の約束」を校正して",
      "「雨の日の約束」を人物設定と照合して",
      "「雨の日の約束」の空行を整えて",
      "「雨の日の約束」の続きを、人物設定を守って書いて",
    ]);
  });

  it("keeps general suggestions when there is no suitable unit", () => {
    const result = getChatTemplates([
      { kind: "volume", title: "第一巻", docExists: true },
      { kind: "chapter", title: "", docExists: true },
      { kind: "scene", title: "場面", docExists: false },
    ]);

    expect(result.targetTitle).toBeNull();
    expect(result.templates.map((template) => template.label)).toEqual([
      "設定を確認",
      "設定に保存",
      "設定メモを整理",
    ]);
    expect(result.templates.every((template) => !/校正|照合|空行|続きを書/.test(template.text))).toBe(true);
    expect(getChatPlaceholder(result.targetTitle)).toContain("対象の話のタイトル");
  });

  it("uses the selected unit title in the composer example", () => {
    expect(getChatPlaceholder("雨の日の約束")).toContain("「雨の日の約束」を校正して");
  });
});
