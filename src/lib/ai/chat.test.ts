import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, callTextProvider: vi.fn() };
});
vi.mock("./system-provider", () => ({ resolveTextProvider: vi.fn() }));
vi.mock("./quota", () => ({ recordAiUsage: vi.fn() }));
vi.mock("@/lib/billing/store", () => ({ getEffectivePlan: vi.fn() }));
vi.mock("@/lib/works/store", () => ({
  getWork: vi.fn(),
  listUnitsForWork: vi.fn(),
}));
vi.mock("@/lib/characters/store", () => ({
  listCharactersForWork: vi.fn(),
}));
vi.mock("@/lib/world/store", () => ({
  listTermsForWork: vi.fn(),
  listTimelineForWork: vi.fn(),
}));
vi.mock("@/lib/settings/store", () => ({
  listSettingDocumentsForWork: vi.fn(),
}));

import { callTextProvider, ClientCallRequiredError } from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { getEffectivePlan } from "@/lib/billing/store";
import { getWork, listUnitsForWork } from "@/lib/works/store";
import { listCharactersForWork } from "@/lib/characters/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { buildWorkChatContext, runWorkChat } from "./chat";

const mockedCallText = vi.mocked(callTextProvider);
const mockedResolveProvider = vi.mocked(resolveTextProvider);
const mockedRecordUsage = vi.mocked(recordAiUsage);
const mockedPlan = vi.mocked(getEffectivePlan);
const mockedGetWork = vi.mocked(getWork);
const mockedListUnits = vi.mocked(listUnitsForWork);
const mockedListCharacters = vi.mocked(listCharactersForWork);
const mockedListTerms = vi.mocked(listTermsForWork);
const mockedListTimeline = vi.mocked(listTimelineForWork);
const mockedListDocuments = vi.mocked(listSettingDocumentsForWork);

function makeProvider(overrides: Record<string, unknown> = {}) {
  return {
    id: "provider-1",
    provider: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
    protocol: "openai_chat",
    kind: "text",
    keyMask: "sk-***",
    updatedAt: "2026-01-01T00:00:00.000Z",
    apiKey: "sk-test",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedPlan.mockResolvedValue("light");
  mockedResolveProvider.mockResolvedValue(makeProvider() as never);
  mockedGetWork.mockResolvedValue({
    id: "work-1",
    title: "テスト小説",
    author: "著者名",
    createdAt: "",
    updatedAt: "",
  });
  mockedListUnits.mockResolvedValue([
    {
      id: "u-1",
      parentId: null,
      kind: "episode",
      title: "第1話 はじまり",
      sortKey: "001",
      charCount: 3000,
      docExists: true,
      updatedAt: "",
    },
  ]);
  mockedListCharacters.mockResolvedValue([
    {
      id: "c-1",
      workId: "work-1",
      name: "太郎",
      kana: "タロウ",
      aliases: [],
      color: null,
      role: "主人公",
      age: "17歳",
      appearance: "黒髪",
      personality: "勇敢",
      background: "村人",
      notes: "",
      isActive: true,
      createdAt: "",
      updatedAt: "",
    },
  ]);
  mockedListTerms.mockResolvedValue([
    {
      id: "t-1",
      workId: "work-1",
      term: "魔力石",
      reading: "まりょくせき",
      category: "アイテム",
      description: "魔力を蓄える石",
      notes: "",
      createdAt: "",
      updatedAt: "",
    },
  ]);
  mockedListTimeline.mockResolvedValue([]);
  mockedListDocuments.mockResolvedValue([]);
  mockedCallText.mockResolvedValue({
    text: "AIからの返答です。",
    usage: { inputTokens: 50, outputTokens: 20, costUsd: 0.001 },
  });
});

describe("chat", () => {
  it("buildWorkChatContext compiles work information into context string", async () => {
    const context = await buildWorkChatContext("user-1", "work-1");
    expect(context).toContain("# 作品\nテスト小説 / 著者名");
    expect(context).toContain("第1話 はじまり (3,000字)");
    expect(context).toContain("太郎: 主人公 / 17歳 / 勇敢");
    expect(context).toContain("魔力石 (アイテム): 魔力を蓄える石");
  });

  it("runWorkChat passes conversation messages including history", async () => {
    const result = await runWorkChat("user-1", {
      workId: "work-1",
      message: "ライバルを考えて",
      history: [
        { role: "user", content: "太郎の性格を深掘りして" },
        { role: "assistant", content: "太郎は勇敢で正義感が強い少年です。" },
      ],
    });

    expect(result.text).toBe("AIからの返答です。");
    expect(mockedCallText).toHaveBeenCalledTimes(1);

    const callArgs = mockedCallText.mock.calls[0]![0];
    expect(callArgs.messages).toEqual([
      { role: "user", content: "太郎の性格を深掘りして" },
      { role: "assistant", content: "太郎は勇敢で正義感が強い少年です。" },
      { role: "user", content: "ライバルを考えて" },
    ]);
    expect(callArgs.system).toContain("作品コンテキスト");
    expect(callArgs.user).toContain("これまでの会話");
    expect(callArgs.user).toContain("太郎の性格を深掘りして");
    expect(callArgs.user).toContain("ライバルを考えて");
    expect(mockedRecordUsage).toHaveBeenCalledWith("user-1", {
      textTokens: 70,
      costUsd: 0.001,
    });
  });

  it("throws ClientCallRequiredError for Sarashina / local providers with messages", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );

    await expect(
      runWorkChat("user-1", {
        workId: "work-1",
        message: "教えて",
        history: [{ role: "user", content: "こんにちは" }],
      }),
    ).rejects.toThrow(ClientCallRequiredError);
  });
});
