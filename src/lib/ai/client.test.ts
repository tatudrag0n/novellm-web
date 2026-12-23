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
      "https://api.mistral.ai/v1/chat/completions",
    );
  });

  function okResponse() {
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: "OK" } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }

  function sentBody(fetchMock: ReturnType<typeof vi.fn>, index: number) {
    const init = fetchMock.mock.calls[index][1] as RequestInit;
    return JSON.parse(String(init.body)) as Record<string, unknown>;
  }

  it("reasoningEffort 指定時は temperature を同時送信しない", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    await callTextProvider({
      provider: provider({
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-v4.1-flash-1017",
        protocol: "openai_chat",
      }),
      system: "sys",
      user: "hello",
      reasoningEffort: "low",
    });
    const body = sentBody(fetchMock, 0);
    expect(body.reasoning_effort).toBe("low");
    expect(body).not.toHaveProperty("temperature");
  });

  it("reasoningEffort 未指定時は temperature 既定値を送る", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    await callTextProvider({
      provider: provider({
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        protocol: "openai_chat",
      }),
      system: "sys",
      user: "hello",
    });
    expect(sentBody(fetchMock, 0).temperature).toBe(0.2);
  });

  it("Mistral は reasoningEffort 指定時も reasoning_effort を送らず temperature を使う", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    await callTextProvider({
      provider: provider({}),
      system: "sys",
      user: "hello",
      reasoningEffort: "low",
    });
    const body = sentBody(fetchMock, 0);
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body.temperature).toBe(0.2);
  });

  it("temperature 競合の 400 では temperature を外して 1 回だけ再試行する", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            error: {
              message:
                "temperature is controlled by reasoning_effort for this model; omit it or use 1.0.",
            },
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }
      return okResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await callTextProvider({
      provider: provider({
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-v4.1-flash-1017",
        protocol: "openai_chat",
      }),
      system: "sys",
      user: "hello",
    });
    expect(result.text).toBe("OK");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBody(fetchMock, 0).temperature).toBe(0.2);
    expect(sentBody(fetchMock, 1)).not.toHaveProperty("temperature");
  });

  it("再試行も 400 ならそれ以上再試行せず、パラメータ起因の hint を出す", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              message:
                "temperature is controlled by reasoning_effort for this model; omit it or use 1.0.",
            },
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      callTextProvider({
        provider: provider({
          baseUrl: "https://api.deepseek.com/v1",
          model: "deepseek-v4.1-flash-1017",
          protocol: "openai_chat",
        }),
        system: "sys",
        user: "hello",
      }),
    ).rejects.toThrow("受け付けないパラメータ");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
