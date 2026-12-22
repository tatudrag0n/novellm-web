import { afterEach, describe, expect, it, vi } from "vitest";
import { testConnection } from "./test-connection";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetchOk() {
  const fetchMock = vi.fn(async (_url: string) => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("testConnection", () => {
  it("Mistral は保存済み protocol が openai_responses でも chat/completions を叩く", async () => {
    const fetchMock = stubFetchOk();
    const result = await testConnection({
      baseUrl: "https://api.mistral.ai/openai/v1",
      model: "mistral-small-latest",
      protocol: "openai_responses",
      apiKey: "test-key",
    });
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.mistral.ai/openai/v1/chat/completions",
    );
  });

  it("Mistral のパス不足・末尾パス付き baseUrl でも正しい URL を叩く", async () => {
    for (const baseUrl of [
      "https://api.mistral.ai",
      "https://api.mistral.ai/v1",
      "https://api.mistral.ai/openai/v1/responses",
      "https://api.mistral.ai/v1/chat/completions",
    ]) {
      const fetchMock = stubFetchOk();
      const result = await testConnection({
        baseUrl,
        model: "mistral-small-latest",
        protocol: "anthropic_messages",
        apiKey: "test-key",
      });
      expect(result.ok).toBe(true);
      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://api.mistral.ai/openai/v1/chat/completions",
      );
    }
  });

  it("他プロバイダーの openai_responses はそのまま responses を叩く", async () => {
    const fetchMock = stubFetchOk();
    const result = await testConnection({
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-test",
      protocol: "openai_responses",
      apiKey: "test-key",
    });
    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
  });
});
