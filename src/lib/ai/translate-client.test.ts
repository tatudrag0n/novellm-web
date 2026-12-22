import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestEnglishTranslation } from "./translate-client";

const PROVIDER_ID = "11111111-2222-4333-8444-555555555555";

interface FetchCall {
  url: string;
  body: Record<string, unknown>;
}

interface StubResponse {
  /** json() が返す値 */
  json?: unknown;
  /** text() が返す値(クライアント実行の chat/completions で使う) */
  text?: string;
  ok?: boolean;
}

/** fetch をスタブし、送信された URL と body を記録する(応答は順番に消費) */
function stubFetch(...responses: StubResponse[]): FetchCall[] {
  const calls: FetchCall[] = [];
  let index = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    });
    const response = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return {
      ok: response?.ok ?? true,
      json: async () => response?.json,
      text: async () => response?.text ?? JSON.stringify(response?.json ?? null),
    } as unknown as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

/** サーバーがクライアント実行(クライアント実行プロバイダー / ローカル LLM)を要求したときの応答 */
const CLIENT_CALL_PAYLOAD = {
  clientCall: true,
  provider: {
    baseUrl: "https://sarashina.example.com/v1",
    model: "gpt-test",
    apiKey: "sk-test",
  },
  request: { system: "system", user: "user", maxTokens: 100 },
};

/** クライアント実行したときの chat/completions 応答 */
const CLIENT_CALL_RESPONSE: StubResponse = {
  text: JSON.stringify({ choices: [{ message: { content: "The dragon flew." } }] }),
};

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("requestEnglishTranslation: ボディ組み立て", () => {
  it("providerId を指定するとボディに含める", async () => {
    const calls = stubFetch({ json: { text: "The dragon flew." } });

    const result = await requestEnglishTranslation("  ドラゴンが飛んだ。  ", {
      providerId: PROVIDER_ID,
    });

    expect(result).toBe("The dragon flew.");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/ai/translate");
    expect(calls[0].body).toEqual({
      text: "ドラゴンが飛んだ。",
      providerId: PROVIDER_ID,
    });
  });

  it("providerId を省略するとボディに含めない(従来どおり既定プロバイダー)", async () => {
    const calls = stubFetch({ json: { text: "The dragon flew." } });

    await requestEnglishTranslation("本文");

    expect(calls[0].body).toEqual({ text: "本文" });
    expect(calls[0].body).not.toHaveProperty("providerId");
  });

  it("空白だけの providerId は無指定として扱う", async () => {
    const calls = stubFetch({ json: { text: "The dragon flew." } });

    await requestEnglishTranslation("本文", { providerId: "   " });

    expect(calls[0].body).not.toHaveProperty("providerId");
  });

  it("clientCall の再送でも providerId を維持する", async () => {
    const calls = stubFetch(
      { json: CLIENT_CALL_PAYLOAD },
      CLIENT_CALL_RESPONSE,
      { json: { text: "The dragon flew." } },
    );

    const result = await requestEnglishTranslation("ドラゴンが飛んだ。", {
      providerId: PROVIDER_ID,
    });

    expect(result).toBe("The dragon flew.");
    expect(calls).toHaveLength(3);
    // 1 回目: サーバーへの英訳リクエスト(providerId 付き)
    expect(calls[0].url).toBe("/api/ai/translate");
    expect(calls[0].body).toEqual({ text: "ドラゴンが飛んだ。", providerId: PROVIDER_ID });
    // 2 回目: サーバーが返したプロバイダー情報でクライアント実行
    expect(calls[1].url).toBe("https://sarashina.example.com/v1/chat/completions");
    // 3 回目: 訳文を添えて再送。providerId が維持されている
    expect(calls[2].url).toBe("/api/ai/translate");
    expect(calls[2].body).toEqual({
      text: "ドラゴンが飛んだ。",
      providerId: PROVIDER_ID,
      clientText: "The dragon flew.",
    });
  });
});

describe("requestEnglishTranslation: エラー表示", () => {
  it("本文が空なら通信しない", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestEnglishTranslation("   \n ")).rejects.toThrow(
      "翻訳する本文がありません",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("訳文が空ならエラー", async () => {
    stubFetch({ json: { text: "   " } });

    await expect(requestEnglishTranslation("本文")).rejects.toThrow("英訳の結果が空でした");
  });

  it("日本語のサーバーエラーはそのまま見せる(プロバイダー未解決など)", async () => {
    stubFetch({
      json: { error: "AI が利用できません。AI設定を確認してください。" },
      ok: false,
    });

    await expect(requestEnglishTranslation("本文", { providerId: PROVIDER_ID })).rejects.toThrow(
      "AI が利用できません。AI設定を確認してください。",
    );
  });

  it("プロバイダー側の HTTP 401 は AI設定 を見るよう案内する", async () => {
    stubFetch({ json: { error: "HTTP 401 unauthorized" }, ok: false });

    await expect(requestEnglishTranslation("本文")).rejects.toThrow(
      /AIのAPIキーが無効か権限がありません/,
    );
  });

  it("プロバイダー側の HTTP 429 は待つよう案内する", async () => {
    stubFetch({ json: { error: "HTTP 429 rate_limit_exceeded" }, ok: false });

    await expect(requestEnglishTranslation("本文")).rejects.toThrow(/AIのレート制限に達しました/);
  });

  it("ログイン切れは再読み込みを案内する", async () => {
    stubFetch({ json: { error: "ログインが必要です" }, ok: false });

    await expect(requestEnglishTranslation("本文")).rejects.toThrow(
      /ログインの有効期限が切れました/,
    );
  });
});
