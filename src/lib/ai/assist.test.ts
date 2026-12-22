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
import { ASSIST_SYSTEM, assistUser } from "./assist-prompts";
import {
  ASSIST_AI_MAX_CHARS,
  ASSIST_LOCAL_MAX_CHARS,
  ASSIST_MAX_TOKENS,
  normalizeAssistText,
  runAssist,
} from "./assist";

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
    text: "編集済みの本文。",
    usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.01 },
  });
});

describe("assist-prompts", () => {
  it("本文だけを返させる指示を含む", () => {
    expect(ASSIST_SYSTEM).toContain("出力は編集後の本文だけ");
    expect(ASSIST_SYSTEM).toContain("要約");
    expect(ASSIST_SYSTEM).toContain("段落の数・順序・空行");
    expect(ASSIST_SYSTEM).toContain("コードフェンス");
  });

  it("ユーザープロンプトに指示と本文を埋め込む", () => {
    expect(assistUser("本文です。", "もっと簡潔に")).toBe(
      "# 指示\nもっと簡潔に\n\n# 本文\n本文です。",
    );
  });
});

describe("runAssist: ローカル整形への分岐", () => {
  it("「空行を整えて」は AI を呼ばずに即時に整形する", async () => {
    const result = await runAssist("user-1", {
      text: "一行目\n\n\n\n二行目",
      instruction: "空行を整えて",
    });
    expect(result).toEqual({ text: "一行目\n\n二行目", changed: true, local: true });
    expect(mockedCallText).not.toHaveBeenCalled();
    expect(mockedResolveProvider).not.toHaveBeenCalled();
    expect(mockedRecordUsage).not.toHaveBeenCalled();
  });

  it("「字下げして」は各行頭に全角スペースを付ける", async () => {
    const result = await runAssist("user-1", { text: "あ\nい", instruction: "字下げして" });
    expect(result.text).toBe("　あ\n　い");
    expect(result.local).toBe(true);
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("「空行を全部消して」は空行を削除する", async () => {
    const result = await runAssist("user-1", {
      text: "あ\n\nい\n\n",
      instruction: "空行を全部消して",
    });
    expect(result.text).toBe("あ\nい\n");
    expect(result.local).toBe(true);
  });

  it("変化がなければ changed: false", async () => {
    const result = await runAssist("user-1", {
      text: "一行目\n\n二行目",
      instruction: "空行を詰めて",
    });
    expect(result).toEqual({ text: "一行目\n\n二行目", changed: false, local: true });
  });

  it("AI の上限(2万文字)を超えていてもローカル整形なら通る", async () => {
    const text = `${"あ".repeat(30_000)}\n\n\n${"い".repeat(10)}`;
    const result = await runAssist("user-1", { text, instruction: "空行を整えて" });
    expect(result.local).toBe(true);
    expect(result.text).not.toContain("\n\n\n\n");
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("ローカル整形の上限(20万文字)を超えたら日本語エラー", async () => {
    const text = "あ".repeat(ASSIST_LOCAL_MAX_CHARS + 1);
    await expect(runAssist("user-1", { text, instruction: "空行を整えて" })).rejects.toThrow(
      "本文が長すぎます(ローカル整形の上限は20万文字です)",
    );
  });
});

describe("runAssist: AI 実行", () => {
  const input = { text: "彼は走った。", instruction: "もっと簡潔にして" };

  it("プロンプトを組み立てて AI を呼び、利用量を記録する", async () => {
    const result = await runAssist("user-1", input);
    expect(mockedCallText).toHaveBeenCalledTimes(1);
    expect(mockedCallText).toHaveBeenCalledWith(
      expect.objectContaining({
        system: ASSIST_SYSTEM,
        user: assistUser("彼は走った。", "もっと簡潔にして"),
        maxTokens: ASSIST_MAX_TOKENS,
        reasoningEffort: "low",
      }),
    );
    expect(mockedRecordUsage).toHaveBeenCalledWith("user-1", {
      textTokens: 15,
      costUsd: 0.01,
    });
    expect(result).toEqual({
      text: "編集済みの本文。",
      changed: true,
      provider: "OpenAI",
      model: "gpt-test",
    });
  });

  it("providerId をプロバイダー解決に渡す", async () => {
    await runAssist("user-1", { ...input, providerId: "provider-2" });
    expect(mockedResolveProvider).toHaveBeenCalledWith("user-1", "light", "provider-2");
  });

  it("コードフェンスを剥がす", async () => {
    mockedCallText.mockResolvedValueOnce({ text: "```\n彼は走った。\n```" });
    expect((await runAssist("user-1", input)).text).toBe("彼は走った。");
  });

  it("先頭の「編集後:」ラベルを剥がす", async () => {
    mockedCallText.mockResolvedValueOnce({ text: "編集後:\n彼は走った。" });
    expect((await runAssist("user-1", input)).text).toBe("彼は走った。");
  });

  it("全体を囲む引用符を剥がす", async () => {
    mockedCallText.mockResolvedValueOnce({ text: '"彼は走った。"' });
    expect((await runAssist("user-1", input)).text).toBe("彼は走った。");
  });

  it("AI の応答が空なら日本語エラー", async () => {
    mockedCallText.mockResolvedValueOnce({ text: "   \n " });
    await expect(runAssist("user-1", input)).rejects.toThrow("AI の編集結果が空でした");
  });

  it("AI の上限(2万文字)を超えたら日本語エラー", async () => {
    const text = "あ".repeat(ASSIST_AI_MAX_CHARS + 1);
    await expect(runAssist("user-1", { text, instruction: "もっと簡潔にして" })).rejects.toThrow(
      /AI で編集できるのは2万文字までです/,
    );
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("プロバイダーが無ければ日本語エラー", async () => {
    mockedResolveProvider.mockResolvedValueOnce(null);
    await expect(runAssist("user-1", input)).rejects.toThrow(
      "AI が利用できません。AI設定を確認してください。",
    );
  });
});

describe("runAssist: クライアント実行の契約", () => {
  const input = { text: "彼は走った。", instruction: "もっと簡潔にして" };

  it("クライアント実行プロバイダーは ClientCallRequiredError を投げる", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );
    const error = await runAssist("user-1", input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ClientCallRequiredError);
    const data = (error as ClientCallRequiredError).data;
    expect(data.provider.baseUrl).toBe("https://sarashina.example.com/v1");
    expect(data.provider.model).toBe("gpt-test");
    expect(data.system).toBe(ASSIST_SYSTEM);
    expect(data.user).toBe(assistUser("彼は走った。", "もっと簡潔にして"));
    expect(data.maxTokens).toBe(ASSIST_MAX_TOKENS);
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("ローカル LLM も ClientCallRequiredError を投げる", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "http://localhost:1234/v1" }) as never,
    );
    await expect(runAssist("user-1", input)).rejects.toBeInstanceOf(ClientCallRequiredError);
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("clientText があれば AI を呼ばずにその結果を使う", async () => {
    const result = await runAssist("user-1", {
      ...input,
      clientText: "```\n彼は走った。\n```",
    });
    expect(result.text).toBe("彼は走った。");
    expect(result.changed).toBe(false);
    expect(result.provider).toBe("OpenAI");
    expect(result.model).toBe("gpt-test");
    expect(mockedCallText).not.toHaveBeenCalled();
    expect(mockedRecordUsage).not.toHaveBeenCalled();
  });

  it("clientText が空文字なら通常の AI 実行に進む", async () => {
    const result = await runAssist("user-1", { ...input, clientText: "  " });
    expect(result.text).toBe("編集済みの本文。");
    expect(mockedCallText).toHaveBeenCalledTimes(1);
  });
});

describe("runAssist: 入力の検証", () => {
  it("本文が空なら日本語エラー", async () => {
    await expect(runAssist("user-1", { text: "  \n ", instruction: "整えて" })).rejects.toThrow(
      "編集する本文がありません",
    );
  });

  it("指示が空なら日本語エラー", async () => {
    await expect(runAssist("user-1", { text: "本文", instruction: "  " })).rejects.toThrow(
      "指示を入力してください",
    );
  });
});

describe("normalizeAssistText", () => {
  it("素の本文はそのまま返す", () => {
    expect(normalizeAssistText("彼は走った。\n彼女は笑った。")).toBe("彼は走った。\n彼女は笑った。");
  });

  it("改行コードを LF に正規化し、前後の空白を落とす", () => {
    expect(normalizeAssistText("  あ\r\nい\r\n")).toBe("あ\nい");
  });

  it("言語指定つきのコードフェンスを剥がす", () => {
    expect(normalizeAssistText("```text\n本文です。\n```")).toBe("本文です。");
  });

  it("ラベルのバリエーションを剥がす", () => {
    expect(normalizeAssistText("結果：\n本文")).toBe("本文");
    expect(normalizeAssistText("修正後: 本文")).toBe("本文");
    expect(normalizeAssistText("出力：本文")).toBe("本文");
  });

  it("本文中のラベル行は剥がさない", () => {
    expect(normalizeAssistText("彼は言った。\n結果：\nそうなった。")).toBe(
      "彼は言った。\n結果：\nそうなった。",
    );
  });

  it("空文字は空文字", () => {
    expect(normalizeAssistText("")).toBe("");
    expect(normalizeAssistText("   ")).toBe("");
  });
});
