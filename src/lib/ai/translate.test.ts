import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, callTextProvider: vi.fn() };
});
vi.mock("./system-provider", () => ({ resolveTextProvider: vi.fn() }));
vi.mock("./quota", () => ({ recordAiUsage: vi.fn() }));
vi.mock("@/lib/billing/store", () => ({ getEffectivePlan: vi.fn() }));

import { callTextProvider, ClientCallRequiredError } from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { translateToEnglish, TRANSLATE_MAX_TOKENS } from "./translate";
import { TRANSLATE_SYSTEM, translateUser } from "./translate-prompts";

function makeProvider(overrides: Record<string, unknown> = {}) {
  return {
    id: "provider-1",
    provider: "openai",
    label: "OpenAI",
    baseUrl: "https://api.example.com/v1",
    model: "gpt-test",
    protocol: "openai_chat",
    kind: "text",
    keyMask: "sk-***",
    updatedAt: "2026-01-01T00:00:00.000Z",
    apiKey: "sk-test",
    ...overrides,
  };
}

const mockedCallText = vi.mocked(callTextProvider);
const mockedResolveProvider = vi.mocked(resolveTextProvider);
const mockedRecordUsage = vi.mocked(recordAiUsage);
const mockedPlan = vi.mocked(getEffectivePlan);

beforeEach(() => {
  vi.clearAllMocks();
  mockedPlan.mockResolvedValue("light");
  mockedResolveProvider.mockResolvedValue(makeProvider() as never);
  mockedCallText.mockResolvedValue({
    text: "The dragon flew.",
    usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.01 },
  });
});

describe("translate-prompts", () => {
  it("小説向けの英訳指示を含む", () => {
    expect(TRANSLATE_SYSTEM).toContain("英語");
    expect(TRANSLATE_SYSTEM).toContain("段落構造");
    expect(TRANSLATE_SYSTEM).toContain("固有名詞");
    expect(TRANSLATE_SYSTEM).toContain("本文に無い情報を足さない");
  });

  it("ユーザープロンプトに本文を埋め込む", () => {
    expect(translateUser("ドラゴンが飛んだ。")).toBe("# 本文\nドラゴンが飛んだ。");
  });
});

describe("translateToEnglish: サーバー実行", () => {
  it("訳文を返し、プロンプトを組み立てて利用量を記録する", async () => {
    const result = await translateToEnglish("ドラゴンが飛んだ。", { userId: "user-1" });
    expect(result).toBe("The dragon flew.");
    expect(mockedCallText).toHaveBeenCalledTimes(1);
    expect(mockedCallText).toHaveBeenCalledWith(
      expect.objectContaining({
        system: TRANSLATE_SYSTEM,
        user: translateUser("ドラゴンが飛んだ。"),
        maxTokens: TRANSLATE_MAX_TOKENS,
      }),
    );
    expect(mockedRecordUsage).toHaveBeenCalledWith("user-1", {
      textTokens: 15,
      costUsd: 0.01,
    });
  });

  it("providerId をプロバイダー解決に渡す", async () => {
    await translateToEnglish("本文", { userId: "user-1", providerId: "provider-2" });
    expect(mockedResolveProvider).toHaveBeenCalledWith("user-1", "light", "provider-2");
  });

  it("providerId で選んだプロバイダーで実際に呼び出す", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ id: "provider-2", label: "Provider 2", model: "gpt-2" }) as never,
    );

    await translateToEnglish("本文", { userId: "user-1", providerId: "provider-2" });

    expect(mockedResolveProvider).toHaveBeenCalledWith("user-1", "light", "provider-2");
    expect(mockedCallText).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: expect.objectContaining({ id: "provider-2", model: "gpt-2" }),
      }),
    );
  });

  it("providerId を省略したときは既定プロバイダーで解決する", async () => {
    await translateToEnglish("本文", { userId: "user-1" });

    expect(mockedResolveProvider).toHaveBeenCalledWith("user-1", "light", undefined);
    expect(mockedCallText).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: expect.objectContaining({ id: "provider-1" }),
      }),
    );
  });

  it("入力をプランの上限文字数で切り詰める", async () => {
    const limit = aiLimits("light").maxInputChars;
    const longText = "あ".repeat(limit + 100);
    await translateToEnglish(longText, { userId: "user-1" });
    const request = mockedCallText.mock.calls[0][0];
    expect(request.user).toBe(translateUser("あ".repeat(limit)));
  });

  it("コードフェンスや全体を囲む引用符を落とす", async () => {
    mockedCallText.mockResolvedValueOnce({ text: "```\nThe dragon flew.\n```" });
    expect(await translateToEnglish("本文", { userId: "user-1" })).toBe("The dragon flew.");

    mockedCallText.mockResolvedValueOnce({ text: '"The dragon flew."' });
    expect(await translateToEnglish("本文", { userId: "user-1" })).toBe("The dragon flew.");
  });
});

describe("translateToEnglish: クライアント実行の契約", () => {
  it("クライアント実行プロバイダーは ClientCallRequiredError を投げる", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );
    const error = await translateToEnglish("ドラゴンが飛んだ。", { userId: "user-1" }).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ClientCallRequiredError);
    expect(error.data.provider.baseUrl).toBe("https://sarashina.example.com/v1");
    expect(error.data.provider.model).toBe("gpt-test");
    expect(error.data.provider.apiKey).toBe("sk-test");
    expect(error.data.system).toBe(TRANSLATE_SYSTEM);
    expect(error.data.user).toBe(translateUser("ドラゴンが飛んだ。"));
    expect(error.data.maxTokens).toBe(TRANSLATE_MAX_TOKENS);
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("ローカル LLM もクライアント実行を要求する", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "http://localhost:1234/v1" }) as never,
    );
    await expect(translateToEnglish("本文", { userId: "user-1" })).rejects.toBeInstanceOf(
      ClientCallRequiredError,
    );
  });

  it("clientText があればサーバー呼び出しをせずにその訳文を返す", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );
    const result = await translateToEnglish("ドラゴンが飛んだ。", {
      userId: "user-1",
      clientText: "The dragon flew.",
    });
    expect(result).toBe("The dragon flew.");
    expect(mockedCallText).not.toHaveBeenCalled();
    expect(mockedRecordUsage).not.toHaveBeenCalled();
  });

  it("clientText が空白だけならクライアント実行要求として扱う", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );
    await expect(
      translateToEnglish("本文", { userId: "user-1", clientText: "   " }),
    ).rejects.toBeInstanceOf(ClientCallRequiredError);
  });
});

describe("translateToEnglish: エラー伝播", () => {
  it("プロバイダーのエラーをそのまま伝播する", async () => {
    mockedCallText.mockRejectedValue(new Error("AI の応答がタイムアウトしました"));
    await expect(translateToEnglish("本文", { userId: "user-1" })).rejects.toThrow(
      "AI の応答がタイムアウトしました",
    );
    expect(mockedRecordUsage).not.toHaveBeenCalled();
  });

  it("本文が空ならエラー", async () => {
    await expect(translateToEnglish("", { userId: "user-1" })).rejects.toThrow(
      "翻訳する本文がありません",
    );
    await expect(translateToEnglish("   \n ", { userId: "user-1" })).rejects.toThrow(
      "翻訳する本文がありません",
    );
    expect(mockedResolveProvider).not.toHaveBeenCalled();
  });

  it("プロバイダーが無ければエラー", async () => {
    mockedResolveProvider.mockResolvedValue(null);
    await expect(translateToEnglish("本文", { userId: "user-1" })).rejects.toThrow(
      "AI が利用できません。AI設定を確認してください。",
    );
  });

  it("削除済みなどの providerId で解決できないときも AI設定 を見るよう促す", async () => {
    mockedResolveProvider.mockResolvedValue(null);
    await expect(
      translateToEnglish("本文", { userId: "user-1", providerId: "deleted-provider" }),
    ).rejects.toThrow("AI が利用できません。AI設定を確認してください。");
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("応答が空ならエラー", async () => {
    mockedCallText.mockResolvedValue({ text: "   " });
    await expect(translateToEnglish("本文", { userId: "user-1" })).rejects.toThrow(
      "英訳の結果が空でした",
    );
  });
});
