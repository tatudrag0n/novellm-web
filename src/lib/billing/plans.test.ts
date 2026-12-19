import { describe, expect, it } from "vitest";
import {
  asPlanId,
  aiLimits,
  hasFeature,
  planPrice,
  worksLimitMessage,
  PLANS,
  type Feature,
} from "./plans";
import { planLimits } from "./store";

const ALL_FEATURES: Feature[] = [
  "settings_library",
  "generate",
  "voice_input",
  "image_generation",
];

describe("billing plans", () => {
  it("ベータ終了後(false)は Free で設定集も本文生成も使えない", () => {
    expect(hasFeature("free", "settings_library", false)).toBe(false);
    expect(hasFeature("free", "generate", false)).toBe(false);
  });

  it("ベータ終了後(false)はプランどおりの機能制限に戻る", () => {
    expect(hasFeature("light", "settings_library", false)).toBe(true);
    expect(hasFeature("light", "voice_input", false)).toBe(true);
    expect(hasFeature("light", "generate", false)).toBe(false);
    expect(hasFeature("medium", "generate", false)).toBe(true);
    expect(hasFeature("medium", "image_generation", false)).toBe(false);
    expect(hasFeature("heavy", "image_generation", false)).toBe(true);
  });

  it("ベータ期間中(既定)は Free でも全機能が使える", () => {
    for (const feature of ALL_FEATURES) {
      expect(hasFeature("free", feature)).toBe(true);
      expect(hasFeature("free", feature, true)).toBe(true);
    }
  });

  it("上位プランほど AI の上限が高い", () => {
    expect(aiLimits("nova").requestsPerMinute).toBeGreaterThan(
      aiLimits("heavy").requestsPerMinute,
    );
    expect(aiLimits("heavy", false).maxInputChars).toBeGreaterThan(
      aiLimits("medium", false).maxInputChars,
    );
  });

  it("ベータ期間中は入力文字数と画像枚数が底上げされ、レート制限は据え置く", () => {
    const free = aiLimits("free");
    expect(free.maxInputChars).toBe(60_000);
    expect(free.imagesPerMonth).toBe(20);
    expect(free.requestsPerMinute).toBe(PLANS.free.aiRequestsPerMinute);
    // 運営 AI の月次枠はベータ中も増やさない(運営 AI 自体を提供しない)
    expect(free.textTokensPerMonth).toBe(0);
    // 上位プランの上限は下げない
    expect(aiLimits("nova").maxInputChars).toBe(PLANS.nova.aiMaxInputChars);
    expect(aiLimits("nova").imagesPerMonth).toBe(PLANS.nova.aiImagesPerMonth);
  });

  it("ベータ終了後(false)は AI 上限もプランどおりに戻る", () => {
    expect(aiLimits("free", false).maxInputChars).toBe(PLANS.free.aiMaxInputChars);
    expect(aiLimits("free", false).imagesPerMonth).toBe(0);
  });

  it("ベータ期間中は作品 20 件・履歴 100 件まで、終了後は Free の上限に戻る", () => {
    expect(planLimits("free")).toEqual({ works: 20, revisions: 100 });
    expect(planLimits("free", false)).toEqual({ works: 2, revisions: 10 });
    // 有料プランの無制限はベータ中もそのまま
    expect(planLimits("light")).toEqual({ works: null, revisions: null });
  });

  it("作品数上限の案内はベータ中は購入できないプランへ誘導しない", () => {
    expect(worksLimitMessage("free", 20)).toContain("ベータ期間中は作品 20 件まで");
    expect(worksLimitMessage("free", 20)).not.toContain("アップグレード");
    expect(worksLimitMessage("free", 2, false)).toContain("アップグレード");
  });

  it("年払いは月額の 10 か月分", () => {
    expect(planPrice("light", "year")).toBe(PLANS.light.monthly * 10);
    expect(planPrice("medium", "year")).toBe(PLANS.medium.monthly * 10);
    expect(planPrice("heavy", "year")).toBe(PLANS.heavy.monthly * 10);
    expect(planPrice("nova", "year")).toBe(PLANS.nova.monthly * 10);
  });

  it("不明なプランは free として扱う", () => {
    expect(asPlanId("unknown")).toBe("free");
    expect(asPlanId("nova")).toBe("nova");
  });
});
