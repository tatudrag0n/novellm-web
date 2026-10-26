import { afterEach, describe, expect, it } from "vitest";
import { callImageProvider } from "./image";
import type { ProviderWithKey } from "@/lib/byok/types";

const baseProvider: ProviderWithKey = {
  id: "p1",
  provider: "test",
  label: "test",
  baseUrl: "https://example.com/v1",
  model: "test-model",
  protocol: "openai_images",
  kind: "image",
  keyMask: "sk-…test",
  updatedAt: new Date().toISOString(),
  apiKey: "sk-test",
};

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

function mockFetch(handler: (url: string, init?: RequestInit) => Response): string[] {
  const calls: string[] = [];
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

describe("callImageProvider", () => {
  it("OpenRouter は /images を呼び、media_type を読む", async () => {
    const calls = mockFetch(
      () =>
        new Response(
          JSON.stringify({ data: [{ b64_json: "aGk=", media_type: "image/png" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    const result = await callImageProvider(
      { ...baseProvider, protocol: "openrouter_images", baseUrl: "https://openrouter.ai/api/v1" },
      "a prompt",
      "1024x1536",
    );
    expect(calls[0]).toBe("https://openrouter.ai/api/v1/images");
    expect(result.mimeType).toBe("image/png");
    expect(new TextDecoder().decode(result.bytes)).toBe("hi");
  });

  it("OpenAI は /images/generations を呼ぶ", async () => {
    const calls = mockFetch(
      () =>
        new Response(JSON.stringify({ data: [{ b64_json: "aGk=" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await callImageProvider(baseProvider, "a prompt", "1024x1024");
    expect(calls[0]).toBe("https://example.com/v1/images/generations");
    expect(result.mimeType).toBe("image/png");
  });

  it("HTTP エラーはメッセージにする", async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ error: { message: "invalid key" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
    );
    await expect(callImageProvider(baseProvider, "a prompt", "1024x1024")).rejects.toThrow(
      "invalid key",
    );
  });
});
