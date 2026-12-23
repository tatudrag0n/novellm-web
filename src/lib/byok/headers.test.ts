import { describe, expect, it } from "vitest";
import {
  formatProviderError,
  isMistral,
  normalizeProviderBaseUrl,
  resolveProviderProtocol,
} from "./headers";

describe("normalizeProviderBaseUrl", () => {
  it("Mistral は保存済みパスによらず公式の通常経路 /v1 へ寄せる", () => {
    for (const base of [
      "https://api.mistral.ai",
      "https://api.mistral.ai/",
      "https://api.mistral.ai/v1",
      "https://api.mistral.ai/v1/",
      "https://api.mistral.ai/openai",
      "https://api.mistral.ai/openai/v1",
      "https://api.mistral.ai/openai/v1/",
    ]) {
      expect(normalizeProviderBaseUrl(base)).toBe("https://api.mistral.ai/v1");
    }
  });

  it("末尾の /chat/completions・/responses を剥がす", () => {
    expect(
      normalizeProviderBaseUrl("https://api.mistral.ai/openai/v1/chat/completions"),
    ).toBe("https://api.mistral.ai/v1");
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/openai/v1/responses")).toBe(
      "https://api.mistral.ai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/v1/chat/completions")).toBe(
      "https://api.mistral.ai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/v1/responses/")).toBe(
      "https://api.mistral.ai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.mistral.ai/responses")).toBe(
      "https://api.mistral.ai/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.openai.com/v1/chat/completions")).toBe(
      "https://api.openai.com/v1",
    );
    expect(normalizeProviderBaseUrl("https://api.openai.com/v1/responses")).toBe(
      "https://api.openai.com/v1",
    );
  });

  it("他プロバイダーはそのまま", () => {
    expect(normalizeProviderBaseUrl("https://api.deepseek.com/v1")).toBe(
      "https://api.deepseek.com/v1",
    );
    expect(isMistral("https://api.mistral.ai/v1")).toBe(true);
    expect(isMistral("https://api.mistral.ai/openai/v1")).toBe(true);
    expect(isMistral("https://api.deepseek.com/v1")).toBe(false);
  });
});

describe("resolveProviderProtocol", () => {
  it("Mistral は保存済み protocol によらず Chat Completions に強制する", () => {
    for (const protocol of [
      "openai_responses",
      "anthropic_messages",
      "openai_images",
      "openai_chat",
    ] as const) {
      expect(resolveProviderProtocol("https://api.mistral.ai/v1", protocol)).toBe(
        "openai_chat",
      );
      expect(resolveProviderProtocol("https://api.mistral.ai", protocol)).toBe("openai_chat");
    }
  });

  it("他プロバイダーは保存済み protocol のまま", () => {
    expect(resolveProviderProtocol("https://api.openai.com/v1", "openai_responses")).toBe(
      "openai_responses",
    );
    expect(resolveProviderProtocol("https://api.anthropic.com/v1", "anthropic_messages")).toBe(
      "anthropic_messages",
    );
  });
});

describe("formatProviderError", () => {
  it("ステータスと詳細に原因ヒントを添える", () => {
    expect(formatProviderError(401, "Invalid API Key")).toContain("HTTP 401");
    expect(formatProviderError(401, "Invalid API Key")).toContain("API キー");
    expect(formatProviderError(402, "You need a subscription")).toContain("無料モード");
    expect(formatProviderError(429, "rate limit")).toContain("レート制限");
  });

  it("404 の no Route matched はモデルではなく URL・プロトコルの案内にする", () => {
    const msg = formatProviderError(404, "no Route matched with those values");
    expect(msg).toContain("エンドポイント URL かプロトコル設定");
    expect(msg).not.toContain("モデル名が存在しない");
  });

  it("モデル起因の 404 はモデル名の案内にする", () => {
    expect(formatProviderError(404, "invalid model: foo")).toContain("モデル名が存在しない");
    expect(formatProviderError(404, "model not found")).toContain("モデル名が存在しない");
  });

  it("temperature 競合の 400 はパラメータ起因の案内にする（モデル名・base URL ではない）", () => {
    const msg = formatProviderError(
      400,
      "temperature is controlled by reasoning_effort for this model; omit it or use 1.0.",
    );
    expect(msg).toContain("受け付けないパラメータ");
    expect(msg).not.toContain("base URL を確認");
  });
});
