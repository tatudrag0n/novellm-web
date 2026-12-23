import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR_MESSAGE, callAiEndpoint, callClientProvider } from "./client-executor";

/**
 * NDJSON レスポンスを作る。byteChunk が指定されたらそのバイト数ずつに
 * 分割して流し、行の途中やマルチバイト文字の途中で切れても読めるか確かめる。
 */
function ndjsonResponse(payload: string, byteChunk?: number): Response {
  const bytes = new TextEncoder().encode(payload);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (byteChunk) {
        for (let i = 0; i < bytes.length; i += byteChunk) {
          controller.enqueue(bytes.slice(i, i + byteChunk));
        }
      } else {
        controller.enqueue(bytes);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "application/x-ndjson; charset=utf-8" },
  });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("callAiEndpoint の NDJSON 読み取り", () => {
  it("ping 行を読み飛ばして最終行の result を返す(チャンク分割・日本語の途中切断でも)", async () => {
    const payload =
      '{"type":"ping"}\n' +
      '{"type":"ping"}\n' +
      '{"type":"result","text":"こんにちは、世界","provider":"opencode","model":"test-model"}\n';
    vi.stubGlobal("fetch", vi.fn(async () => ndjsonResponse(payload, 5)));

    const data = await callAiEndpoint<{ text: string; model: string }>("/api/ai/chat", { message: "hi" });
    expect(data.text).toBe("こんにちは、世界");
    expect(data.model).toBe("test-model");
  });

  it("末尾に改行が無い最終行も読む", async () => {
    const payload = '{"type":"ping"}\n{"type":"result","text":"ok"}';
    vi.stubGlobal("fetch", vi.fn(async () => ndjsonResponse(payload)));

    const data = await callAiEndpoint<{ text: string }>("/api/ai/chat", {});
    expect(data.text).toBe("ok");
  });

  it("error 行が来たらそのメッセージで投げる", async () => {
    const payload = '{"type":"ping"}\n{"type":"error","error":"AI が利用できません。AI設定を確認してください。"}\n';
    vi.stubGlobal("fetch", vi.fn(async () => ndjsonResponse(payload)));

    await expect(callAiEndpoint("/api/ai/chat", {})).rejects.toThrow(
      "AI が利用できません。AI設定を確認してください。",
    );
  });

  it("clientCall 行を受けたら クライアント実行プロバイダーを直接呼んで clientText で再 POST し、NDJSON の結果を返す", async () => {
    const clientCallPayload = {
      clientCall: true,
      provider: { baseUrl: "https://sarashina.example.com/v1", model: "m", apiKey: "k" },
      request: { system: "s", user: "u", maxTokens: 100 },
    };
    const bodies: Record<string, unknown>[] = [];
    let endpointCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes("/chat/completions")) {
          return jsonResponse({ choices: [{ message: { content: "生成テキスト" } }] });
        }
        endpointCalls += 1;
        bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        if (endpointCalls === 1) {
          return ndjsonResponse(`{"type":"ping"}\n${JSON.stringify(clientCallPayload)}\n`);
        }
        return ndjsonResponse('{"type":"ping"}\n{"type":"result","text":"最終結果"}\n');
      }),
    );

    const data = await callAiEndpoint<{ text: string }>("/api/ai/chat", { message: "hi" });
    expect(data.text).toBe("最終結果");
    expect(bodies[1]?.clientText).toBe("生成テキスト");
  });
});

describe("callAiEndpoint のプレーン JSON 経路(従来通り)", () => {
  it("JSON レスポンスをそのまま返す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ text: "plain" })));
    const data = await callAiEndpoint<{ text: string }>("/api/ai/translate", {});
    expect(data.text).toBe("plain");
  });

  it("HTTP エラーの JSON は error メッセージで投げる", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: "入力が不正です" }, 400)));
    await expect(callAiEndpoint("/api/ai/chat", {})).rejects.toThrow("入力が不正です");
  });
});

describe("ネットワーク失敗の日本語化", () => {
  it("callAiEndpoint: fetch の TypeError を日本語メッセージへ変換する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Load failed");
      }),
    );
    await expect(callAiEndpoint("/api/ai/chat", {})).rejects.toThrow(NETWORK_ERROR_MESSAGE);
  });

  it("callClientProvider: fetch の TypeError を日本語メッセージへ変換する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(
      callClientProvider(
        { baseUrl: "https://sarashina.example.com/v1", model: "m", apiKey: "k" },
        { system: "s", user: "u", maxTokens: 10 },
      ),
    ).rejects.toThrow(NETWORK_ERROR_MESSAGE);
  });
});

describe("callClientProvider のパラメータ起因 400 再試行", () => {
  const temperatureError = () =>
    jsonResponse(
      {
        error: {
          message:
            "temperature is controlled by reasoning_effort for this model; omit it or use 1.0.",
        },
      },
      400,
    );

  it("temperature 競合の 400 では temperature を外して 1 回だけ再試行する", async () => {
    const bodies: Record<string, unknown>[] = [];
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        calls += 1;
        bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        if (calls === 1) return temperatureError();
        return jsonResponse({ choices: [{ message: { content: "OK" } }] });
      }),
    );
    const text = await callClientProvider(
      { baseUrl: "https://example.com/v1", model: "deepseek-v4.1-flash-1017", apiKey: "k" },
      { system: "s", user: "u", maxTokens: 10 },
    );
    expect(text).toBe("OK");
    expect(calls).toBe(2);
    expect(bodies[0]?.temperature).toBe(0.2);
    expect(bodies[1]).not.toHaveProperty("temperature");
  });

  it("再試行も 400 ならそれ以上再試行しない", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return temperatureError();
      }),
    );
    await expect(
      callClientProvider(
        { baseUrl: "https://example.com/v1", model: "m", apiKey: "k" },
        { system: "s", user: "u", maxTokens: 10 },
      ),
    ).rejects.toThrow("受け付けないパラメータ");
    expect(calls).toBe(2);
  });
});
