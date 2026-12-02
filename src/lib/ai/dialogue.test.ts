import { describe, expect, it } from "vitest";
import { parseDialogueLines } from "./dialogue";

const CHARACTERS = [
  { id: "c-ren", name: "レン", aliases: ["蓮"] },
  { id: "c-mio", name: "ミオ", aliases: [] },
];

describe("parseDialogueLines", () => {
  it("名前：セリフ を構造化し、別名でも引ける", () => {
    const lines = parseDialogueLines(
      "レン：行くぞ\n蓮：合言葉は覚えているな\nミオ: 任せて！",
      CHARACTERS,
    );
    expect(lines).toEqual([
      { speakerId: "c-ren", name: "レン", text: "行くぞ" },
      { speakerId: "c-ren", name: "蓮", text: "合言葉は覚えているな" },
      { speakerId: "c-mio", name: "ミオ", text: "任せて！" },
    ]);
  });

  it("括弧書きは地の文にし、説明文や見出しは捨てる", () => {
    const lines = parseDialogueLines(
      [
        "以下が会話です：",
        "# 会話",
        "（扉が静かに開いた）",
        "レン：……誰だ",
        "知らない人：やあ",
        "",
      ].join("\n"),
      CHARACTERS,
    );
    expect(lines).toEqual([
      { speakerId: null, name: "", text: "（扉が静かに開いた）" },
      { speakerId: "c-ren", name: "レン", text: "……誰だ" },
    ]);
  });
});

import { findSampleLines } from "./dialogue";

describe("findSampleLines", () => {
  it("名前の前後にある引用を実セリフとして拾う", () => {
    const texts = [
      "レンは静かに言った。「行くぞ、ミオ」\nミオは笑った。\n「待ってよ！」とミオが叫んだ。レンは頷いた。",
    ];
    expect(findSampleLines(texts, { name: "レン", aliases: [] })).toEqual(["行くぞ、ミオ"]);
    expect(findSampleLines(texts, { name: "ミオ", aliases: [] })).toContain("待ってよ！");
  });

  it("無関係な引用は拾わない", () => {
    const texts = ["扉には「立入禁止」と書かれていた。"];
    expect(findSampleLines(texts, { name: "レン", aliases: [] })).toEqual([]);
  });
});
