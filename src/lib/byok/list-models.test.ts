import { afterEach, describe, expect, it, vi } from "vitest";
import { listModels, parseModelList } from "./list-models";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("parseModelList", () => {
  it("OpenAI 互換形式（data[].id / name）を名前順で返す", () => {
    const models = parseModelList(
      {
        data: [
          { id: "gpt-b", name: "GPT B" },
          { id: "gpt-a" },
          { id: "gpt-a" },
          { id: "" },
          { name: "no-id" },
        ],
      },
      { baseUrl: "https://api.openai.com/v1", kind: "text" },
    );
    expect(models).toEqual([{ id: "gpt-a" }, { id: "gpt-b", label: "GPT B" }]);
  });

  it("Anthropic 形式（display_name）を表示名にする", () => {
    const models = parseModelList(
      { data: [{ id: "claude-x", display_name: "Claude X" }] },
      { baseUrl: "https://api.anthropic.com/v1", kind: "text" },
    );
    expect(models).toEqual([{ id: "claude-x", label: "Claude X" }]);
  });

  it("Gemini の models/ プレフィックスを剥がす", () => {
    const models = parseModelList(
      { data: [{ id: "models/gemini-3.8-flash" }, { id: "gemini-3.8-pro" }] },
      { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", kind: "text" },
    );
    expect(models.map((m) => m.id)).toEqual(["gemini-3.8-flash", "gemini-3.8-pro"]);
  });

  it("画像プロバイダでは画像系だけに絞る", () => {
    const models = parseModelList(
      {
        data: [
          { id: "openai/gpt-6", architecture: { output_modalities: ["text"] } },
          { id: "openai/gpt-image-1", architecture: { output_modalities: ["image"] } },
          { id: "google/gemini-2.5-flash-image" },
        ],
      },
      { baseUrl: "https://openrouter.ai/api/v1", kind: "image" },
    );
    expect(models.map((m) => m.id)).toEqual([
      "google/gemini-2.5-flash-image",
      "openai/gpt-image-1",
    ]);
  });

  it("画像系が1件も無ければ全件返す", () => {
    const models = parseModelList(
      { data: [{ id: "some-model" }] },
      { baseUrl: "https://api.openai.com/v1", kind: "image" },
    );
    expect(models).toEqual([{ id: "some-model" }]);
  });

  it("data が無い・配列でない場合は空", () => {
    expect(parseModelList(null, { baseUrl: "https://api.openai.com/v1", kind: "text" })).toEqual([]);
    expect(parseModelList({ data: "x" }, { baseUrl: "https://api.openai.com/v1", kind: "text" })).toEqual([]);
  });
});

describe("listModels", () => {
  it("Mistral は保存済み /openai/v1 でも /v1/models を Bearer で叩く", async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(JSON.stringify({ data: [{ id: "mistral-small-latest" }] }), {
          status: 200,
        }),
    );
    const result = await listModels({
      baseUrl: "https://api.mistral.ai/openai/v1",
      protocol: "openai_responses",
      kind: "text",
      apiKey: "test-key",
    });
    expect(result.ok).toBe(true);
    expect(result.models).toEqual([{ id: "mistral-small-latest" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.mistral.ai/v1/models");
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-key");
  });

  it("Anthropic は x-api-key + anthropic-version で limit=1000 を付ける", async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(
          JSON.stringify({ data: [{ id: "claude-x", display_name: "Claude X" }], has_more: false }),
          { status: 200 },
        ),
    );
    const result = await listModels({
      baseUrl: "https://api.anthropic.com/v1",
      protocol: "anthropic_messages",
      kind: "text",
      apiKey: "test-key",
    });
    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/models?limit=1000");
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    expect(headers.Authorization).toBeUndefined();
  });

  it("Anthropic のページング（has_more / after_id）を追随する", async () => {
    const fetchMock = stubFetch((url) =>
      url.includes("after_id=")
        ? new Response(
            JSON.stringify({ data: [{ id: "claude-b" }], has_more: false, last_id: "claude-b" }),
            { status: 200 },
          )
        : new Response(
            JSON.stringify({ data: [{ id: "claude-a" }], has_more: true, last_id: "claude-a" }),
            { status: 200 },
          ),
    );
    const result = await listModels({
      baseUrl: "https://api.anthropic.com/v1",
      protocol: "anthropic_messages",
      kind: "text",
      apiKey: "test-key",
    });
    expect(result.ok).toBe(true);
    expect(result.models.map((m) => m.id)).toEqual(["claude-a", "claude-b"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("after_id=claude-a");
  });

  it("401 はステータス＋原因ヒント付きで失敗し、キーを出さない", async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ detail: "Invalid API Key" }), { status: 401 }),
    );
    const result = await listModels({
      baseUrl: "https://api.mistral.ai/v1",
      protocol: "openai_chat",
      kind: "text",
      apiKey: "secret-test-key",
    });
    expect(result.ok).toBe(false);
    expect(result.models).toEqual([]);
    expect(result.message).toContain("HTTP 401");
    expect(result.message).toContain("API キーが無効か");
    expect(result.message).not.toContain("secret-test-key");
  });

  it("一覧が空なら失敗として案内する", async () => {
    stubFetch(() => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const result = await listModels({
      baseUrl: "http://127.0.0.1:11434/v1",
      protocol: "openai_chat",
      kind: "text",
      apiKey: "ollama",
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("モデル一覧が空");
  });
});
