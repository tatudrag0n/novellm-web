import { afterEach, describe, expect, it, vi } from "vitest";
import { callTextProvider } from "./client";
import type { ProviderWithKey } from "@/lib/byok/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

function provider(overrides: Partial<ProviderWithKey>): ProviderWithKey {
  return {
    id: "p1",
    provider: "mistral",
    label: "Mistral",
    baseUrl: "https://api.mistral.ai/openai/v1",
    model: "mistral-small-latest",
    protocol: "openai_responses",
    kind: "text",
    keyMask: "****",
    updatedAt: "2026-12-22T00:00:00Z",
    apiKey: "test-key",
    ...overrides,
  };
}

describe("callTextProvider", () => {
  it("Mistral は保存済み protocol が openai_responses でも chat/completions を叩く", async () => {
    const fetchMock = vi.fn(
      async (_url: string) =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "OK" } }],
            usage: { prompt_tokens: 1, completion_tokens: 1 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await callTextProvider({
      provider: provider({ baseUrl: "https://api.mistral.ai" }),
      system: "sys",
      user: "hello",
    });
    expect(result.text).toBe("OK");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.mistral.ai/openai/v1/chat/completions",
    );
  });
});
