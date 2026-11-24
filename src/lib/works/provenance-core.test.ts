import { describe, expect, it } from "vitest";
import {
  classifyParagraphs,
  diceSimilarity,
  paragraphHash,
  splitParagraphs,
  summarizeSegments,
  type ParaSegment,
} from "./provenance-core";

const seg = (text: string, s: ParaSegment["s"], w?: number): ParaSegment => ({
  h: paragraphHash(text),
  s,
  c: text.length,
  ...(w !== undefined ? { w } : {}),
});

describe("paragraphHash / splitParagraphs", () => {
  it("空白の違いを吸収して同じハッシュになる", () => {
    expect(paragraphHash("  彼は　歩いた ")).toBe(paragraphHash("彼は 歩いた"));
  });
  it("空行を除いて段落に分ける", () => {
    expect(splitParagraphs("一行目\n\n二行目\n")).toEqual(["一行目", "二行目"]);
  });
});

describe("diceSimilarity", () => {
  it("同一文は1、無関係な文は低い", () => {
    expect(diceSimilarity("彼は静かに歩いた", "彼は静かに歩いた")).toBe(1);
    expect(diceSimilarity("彼は静かに歩いた", "全然関係のない文章です")).toBeLessThan(0.5);
  });
  it("軽い手直しは高い類似度になる", () => {
    expect(diceSimilarity("彼は静かに歩いた。", "彼は静かに歩いた")).toBeGreaterThan(0.8);
  });
});

describe("classifyParagraphs", () => {
  it("記録開始前は unknown（ai_adopt の新規保存は ai）", () => {
    const texts = ["初めての段落"];
    expect(classifyParagraphs([], texts, { reason: "manual" })[0].s).toBe("unknown");
    expect(classifyParagraphs([], texts, { reason: "ai_adopt" })[0].s).toBe("ai");
  });

  it("未変更の段落は来歴を引き継ぐ", () => {
    const old = [seg("AIの段落", "ai"), seg("人の段落", "human")];
    const next = classifyParagraphs(old, ["AIの段落", "人の段落"], {
      reason: "manual",
      oldTexts: ["AIの段落", "人の段落"],
    });
    expect(next.map((s) => s.s)).toEqual(["ai", "human"]);
  });

  it("AI段落の手直しは ai_edited になり類似度が付く", () => {
    const old = [seg("彼は静かに歩いた。", "ai")];
    const next = classifyParagraphs(old, ["彼は静かに歩いた"], {
      reason: "manual",
      oldTexts: ["彼は静かに歩いた。"],
    });
    expect(next[0].s).toBe("ai_edited");
    expect(next[0].w).toBeGreaterThan(0.8);
  });

  it("人の段落の手直しは human のまま", () => {
    const old = [seg("彼女は笑った。", "human")];
    const next = classifyParagraphs(old, ["彼女は笑った"], {
      reason: "auto",
      oldTexts: ["彼女は笑った。"],
    });
    expect(next[0].s).toBe("human");
  });

  it("ヒントがあれば貼り付け・AI挿入として判定する", () => {
    const old = [seg("既存の段落", "human")];
    const pasted = "外部から持ってきた長い文章です";
    const aiText = "AIが書いた新しい段落です";
    const next = classifyParagraphs(old, ["既存の段落", pasted, aiText], {
      reason: "auto",
      oldTexts: ["既存の段落"],
      pasteHashes: new Set([paragraphHash(pasted)]),
      aiHashes: new Set([paragraphHash(aiText)]),
    });
    expect(next.map((s) => s.s)).toEqual(["human", "paste", "ai"]);
  });

  it("ai_adopt の保存で増えた段落は ai、復元で増えた段落は unknown", () => {
    const old = [seg("既存", "human")];
    const byAi = classifyParagraphs(old, ["既存", "増えた"], {
      reason: "ai_adopt",
      oldTexts: ["既存"],
    });
    expect(byAi[1].s).toBe("ai");
    const byRestore = classifyParagraphs(old, ["既存", "増えた"], {
      reason: "restore",
      oldTexts: ["既存"],
    });
    expect(byRestore[1].s).toBe("unknown");
  });
});

describe("summarizeSegments", () => {
  it("AI度は ai_edited を類似度で按分して計算する", () => {
    const totals = summarizeSegments([
      seg("あ".repeat(100), "human"),
      seg("い".repeat(100), "ai"),
      seg("う".repeat(100), "ai_edited", 0.5),
      seg("え".repeat(100), "paste"),
    ]);
    expect(totals.total).toBe(400);
    expect(totals.aiWeighted).toBe(150);
    expect(totals.aiRate).toBeCloseTo(0.375);
  });
});
