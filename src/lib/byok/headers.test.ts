import { describe, expect, it } from "vitest";
import { formatProviderError, isMistral, normalizeProviderBaseUrl } from "./headers";

describe("normalizeProviderBaseUrl", () => {
  it("旧 Mistral プリセットの /v1 を OpenAI 互換パスへ読み替える", () => {
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/v1")).toBe(
      "https://api.mistral.ai/openai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/v1/")).toBe(
      "https://api.mistral.ai/openai/v1",
    );
  });

  it("互換パスと他プロバイダーはそのまま", () => {
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/openai/v1")).toBe(
      "https://api.mistral.ai/openai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.deepseek.com/v1")).toBe(
      "https://api.deepseek.com/v1",
    );
    expect(isMistral("https://api.mistral.ai/openai/v1")).toBe(true);
    expect(isMistral("https://api.deepseek.com/v1")).toBe(false);
  });
});

describe("formatProviderError", () => {
  it("ステータスと詳細に原因ヒントを添える", () => {
    expect(formatProviderError(401, "Invalid API Key")).toContain("HTTP 401");
    expect(formatProviderError(401, "Invalid API Key")).toContain("API キー");
    expect(formatProviderError(402, "You need a subscription")).toContain("無料モード");
    expect(formatProviderError(429, "rate limit")).toContain("レート制限");
  });
});
