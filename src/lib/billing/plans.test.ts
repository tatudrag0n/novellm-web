import { describe, expect, it } from "vitest";
import { asPlanId, aiLimits, hasFeature, planPrice, PLANS } from "./plans";

describe("billing plans", () => {
  it("Free は設定集も本文生成も使えない", () => {
    expect(hasFeature("free", "settings_library")).toBe(false);
    expect(hasFeature("free", "generate")).toBe(false);
  });

  it("Light は設定集と音声入力、Medium は生成も使える", () => {
    expect(hasFeature("light", "settings_library")).toBe(true);
    expect(hasFeature("light", "voice_input")).toBe(true);
    expect(hasFeature("light", "generate")).toBe(false);
    expect(hasFeature("medium", "generate")).toBe(true);
    expect(hasFeature("medium", "image_generation")).toBe(false);
    expect(hasFeature("heavy", "image_generation")).toBe(true);
  });

  it("上位プランほど AI の上限が高い", () => {
    expect(aiLimits("nova").requestsPerMinute).toBeGreaterThan(
      aiLimits("heavy").requestsPerMinute,
    );
    expect(aiLimits("heavy").maxInputChars).toBeGreaterThan(
      aiLimits("medium").maxInputChars,
    );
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
