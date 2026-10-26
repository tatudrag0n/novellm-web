import { describe, expect, it } from "vitest";
import { asPlanId, hasFeature, planPrice, PLANS } from "./plans";

describe("billing plans", () => {
  it("Free は設定集も本文生成も使えない", () => {
    expect(hasFeature("free", "settings_library")).toBe(false);
    expect(hasFeature("free", "generate")).toBe(false);
  });

  it("Light は設定集のみ、Medium は生成も使える", () => {
    expect(hasFeature("light", "settings_library")).toBe(true);
    expect(hasFeature("light", "generate")).toBe(false);
    expect(hasFeature("medium", "generate")).toBe(true);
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
