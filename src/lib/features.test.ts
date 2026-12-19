import { afterEach, describe, expect, it } from "vitest";
import { paidPlansEnabled, systemAiEnabled } from "./features";

afterEach(() => {
  delete process.env.NOVELLM_PAID_PLANS_ENABLED;
  delete process.env.NOVELLM_SYSTEM_AI_ENABLED;
});

describe("ベータ機能ゲート(fail-closed)", () => {
  it("環境変数が未設定なら有料プラン・運営AIとも無効", () => {
    expect(paidPlansEnabled()).toBe(false);
    expect(systemAiEnabled()).toBe(false);
  });

  it('"true" 以外の値では有効にならない', () => {
    process.env.NOVELLM_PAID_PLANS_ENABLED = "1";
    process.env.NOVELLM_SYSTEM_AI_ENABLED = "yes";
    expect(paidPlansEnabled()).toBe(false);
    expect(systemAiEnabled()).toBe(false);
  });

  it('"true" を明示したときだけ有効になる', () => {
    process.env.NOVELLM_PAID_PLANS_ENABLED = "true";
    process.env.NOVELLM_SYSTEM_AI_ENABLED = "true";
    expect(paidPlansEnabled()).toBe(true);
    expect(systemAiEnabled()).toBe(true);
  });
});
