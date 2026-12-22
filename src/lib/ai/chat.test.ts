import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, callTextProvider: vi.fn() };
});
vi.mock("./system-provider", () => ({ resolveTextProvider: vi.fn() }));
vi.mock("./quota", () => ({ recordAiUsage: vi.fn() }));
vi.mock("./chat-actions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./chat-actions")>();
  return { ...actual, applyChatActions: vi.fn() };
});
vi.mock("@/lib/billing/store", () => ({ getEffectivePlan: vi.fn() }));
vi.mock("@/lib/works/store", () => ({
  getWork: vi.fn(),
  listUnitsForWork: vi.fn(),
  getDocForOwnedUnit: vi.fn(),
  listWorks: vi.fn(),
}));
vi.mock("@/lib/expressions/store", () => ({
  listExpressionsForWork: vi.fn(),
}));
vi.mock("@/lib/images/store", () => ({
  listImagesForWork: vi.fn(),
}));
vi.mock("@/lib/layout/repository", () => ({
  getWorkLayout: vi.fn(),
}));
vi.mock("@/lib/ruby/store", () => ({
  listRubyPresets: vi.fn(),
}));
vi.mock("./action-backup", () => ({
  listAiBackups: vi.fn(),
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
import { applyChatActions } from "./chat-actions";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { getEffectivePlan } from "@/lib/billing/store";
import { getDocForOwnedUnit, getWork, listUnitsForWork, listWorks } from "@/lib/works/store";
import { listExpressionsForWork } from "@/lib/expressions/store";
import { listImagesForWork } from "@/lib/images/store";
import { getWorkLayout } from "@/lib/layout/repository";
import { listRubyPresets } from "@/lib/ruby/store";
import { listAiBackups } from "./action-backup";
import { listCharactersForWork } from "@/lib/characters/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { buildWorkChatContext, runWorkChat } from "./chat";

const mockedCallText = vi.mocked(callTextProvider);
const mockedResolveProvider = vi.mocked(resolveTextProvider);
const mockedRecordUsage = vi.mocked(recordAiUsage);
const mockedApplyActions = vi.mocked(applyChatActions);
const mockedPlan = vi.mocked(getEffectivePlan);
const mockedGetWork = vi.mocked(getWork);
const mockedListUnits = vi.mocked(listUnitsForWork);
const mockedListCharacters = vi.mocked(listCharactersForWork);
const mockedListTerms = vi.mocked(listTermsForWork);
const mockedListTimeline = vi.mocked(listTimelineForWork);
const mockedListDocuments = vi.mocked(listSettingDocumentsForWork);
const mockedGetDocForOwnedUnit = vi.mocked(getDocForOwnedUnit);
const mockedListWorks = vi.mocked(listWorks);
const mockedListExpressions = vi.mocked(listExpressionsForWork);
const mockedListImages = vi.mocked(listImagesForWork);
const mockedGetLayout = vi.mocked(getWorkLayout);
const mockedListPresets = vi.mocked(listRubyPresets);
const mockedListBackups = vi.mocked(listAiBackups);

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
    description: "",
    visibility: "private",
    publicSlug: null,
    publishedAt: null,
    showProvenance: true,
    genre: "",
    lengthType: "long",
    tags: [],
    status: "serializing" as const,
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
      visibility: "private" as const,
  publishedAt: null,
  publishAt: null,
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
  mockedGetDocForOwnedUnit.mockResolvedValue(null);
  mockedListWorks.mockResolvedValue([]);
  mockedListExpressions.mockResolvedValue([]);
  mockedListImages.mockResolvedValue([]);
  mockedGetLayout.mockRejectedValue(new Error("no layout"));
  mockedListPresets.mockResolvedValue([]);
  mockedListBackups.mockResolvedValue([]);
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

  it("AI が返した設定操作を保存し、本文からは操作ブロックを取り除く", async () => {
    mockedCallText.mockResolvedValue({
      text: [
        "太郎の年齢を18歳に更新しました。",
        "",
        "```novellm",
        '{"actions":[{"type":"character.update","name":"太郎","fields":{"age":"18歳"}}]}',
        "```",
      ].join("\n"),
      usage: { inputTokens: 50, outputTokens: 20 },
    });
    mockedApplyActions.mockResolvedValue([
      { type: "character.update", label: "人物「太郎」を更新", ok: true, detail: "年齢: 17歳 → 18歳" },
    ]);

    const result = await runWorkChat("user-1", {
      workId: "work-1",
      message: "太郎は18歳にして、設定も直して",
    });

    expect(mockedApplyActions).toHaveBeenCalledWith("user-1", "work-1", [
      { type: "character.update", name: "太郎", fields: { age: "18歳" } },
    ]);
    expect(result.text).toBe("太郎の年齢を18歳に更新しました。");
    expect(result.actions).toEqual([
      { type: "character.update", label: "人物「太郎」を更新", ok: true, detail: "年齢: 17歳 → 18歳" },
    ]);
  });

  it("操作が無いときは actions を返さない", async () => {
    const result = await runWorkChat("user-1", { workId: "work-1", message: "ライバルを考えて" });
    expect(mockedApplyActions).not.toHaveBeenCalled();
    expect(result.actions).toBeUndefined();
  });

  it("クライアント側で生成した応答からも設定操作を反映する", async () => {
    mockedApplyActions.mockResolvedValue([
      { type: "term.create", label: "用語「王都」を追加", ok: true },
    ]);
    const result = await runWorkChat("user-1", {
      workId: "work-1",
      message: "王都を世界観に追加して",
      clientText:
        '王都を追加しました。\n\n```novellm\n{"actions":[{"type":"term.create","term":"王都","fields":{"description":"王国の中心"}}]}\n```',
    });

    expect(mockedApplyActions).toHaveBeenCalledWith("user-1", "work-1", [
      { type: "term.create", term: "王都", fields: { description: "王国の中心" } },
    ]);
    expect(result.text).toBe("王都を追加しました。");
    expect(result.actions).toHaveLength(1);
  });

  it("throws ClientCallRequiredError for client-call / local providers with messages", async () => {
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
