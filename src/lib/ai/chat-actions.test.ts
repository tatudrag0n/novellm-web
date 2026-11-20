import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/characters/store", () => ({
  listCharacters: vi.fn(),
  createCharacter: vi.fn(),
  updateCharacter: vi.fn(),
}));
vi.mock("@/lib/world/store", () => ({
  listTerms: vi.fn(),
  createTerm: vi.fn(),
  updateTerm: vi.fn(),
  listTimeline: vi.fn(),
  createTimelinePoint: vi.fn(),
  updateTimelinePoint: vi.fn(),
}));
vi.mock("@/lib/settings/store", () => ({
  listSettingDocuments: vi.fn(),
  createSettingDocument: vi.fn(),
  updateSettingDocument: vi.fn(),
}));

import { createCharacter, listCharacters, updateCharacter } from "@/lib/characters/store";
import {
  createSettingDocument,
  listSettingDocuments,
  updateSettingDocument,
} from "@/lib/settings/store";
import {
  createTerm,
  createTimelinePoint,
  listTerms,
  listTimeline,
  updateTerm,
  updateTimelinePoint,
} from "@/lib/world/store";
import { applyChatActions, extractChatActions, summarizeChatActions } from "./chat-actions";

const mockedListCharacters = vi.mocked(listCharacters);
const mockedCreateCharacter = vi.mocked(createCharacter);
const mockedUpdateCharacter = vi.mocked(updateCharacter);
const mockedListTerms = vi.mocked(listTerms);
const mockedCreateTerm = vi.mocked(createTerm);
const mockedUpdateTerm = vi.mocked(updateTerm);
const mockedListTimeline = vi.mocked(listTimeline);
const mockedCreateTimeline = vi.mocked(createTimelinePoint);
const mockedUpdateTimeline = vi.mocked(updateTimelinePoint);
const mockedListDocuments = vi.mocked(listSettingDocuments);
const mockedCreateDocument = vi.mocked(createSettingDocument);
const mockedUpdateDocument = vi.mocked(updateSettingDocument);

const taro = {
  id: "c-1",
  workId: "work-1",
  name: "太郎",
  kana: "タロウ",
  aliases: ["タロー"],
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
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedListCharacters.mockResolvedValue([{ ...taro }]);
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
  mockedListTimeline.mockResolvedValue([
    {
      id: "p-1",
      workId: "work-1",
      title: "開戦",
      dateLabel: "1年目",
      description: "",
      sortKey: "10",
      createdAt: "",
      updatedAt: "",
    },
  ]);
  mockedListDocuments.mockResolvedValue([
    {
      id: "d-1",
      workId: "work-1",
      title: "世界観メモ",
      body: "王国は二つに分かれている。",
      sourceName: "AIチャット",
      distributedAt: null,
      createdAt: "",
      updatedAt: "",
    },
  ]);
  mockedUpdateCharacter.mockImplementation(async (_userId, _id, input) => ({ ...taro, ...input, name: input.name }));
  mockedCreateCharacter.mockImplementation(async (_userId, _workId, input) => ({
    ...taro,
    id: "c-2",
    name: input.name,
  }));
  mockedUpdateTerm.mockImplementation(async (_userId, _id, input) => ({
    id: "t-1",
    workId: "work-1",
    term: input.term,
    reading: input.reading ?? "",
    category: input.category ?? "",
    description: input.description ?? "",
    notes: input.notes ?? "",
    createdAt: "",
    updatedAt: "",
  }));
  mockedCreateTerm.mockImplementation(async (_userId, _workId, input) => ({
    id: "t-2",
    workId: "work-1",
    term: input.term,
    reading: input.reading ?? "",
    category: input.category ?? "",
    description: input.description ?? "",
    notes: input.notes ?? "",
    createdAt: "",
    updatedAt: "",
  }));
  mockedUpdateTimeline.mockImplementation(async (_userId, _id, input) => ({
    id: "p-1",
    workId: "work-1",
    title: input.title,
    dateLabel: input.dateLabel ?? "",
    description: input.description ?? "",
    sortKey: "10",
    createdAt: "",
    updatedAt: "",
  }));
  mockedCreateTimeline.mockImplementation(async (_userId, _workId, input) => ({
    id: "p-2",
    workId: "work-1",
    title: input.title,
    dateLabel: input.dateLabel ?? "",
    description: input.description ?? "",
    sortKey: "20",
    createdAt: "",
    updatedAt: "",
  }));
  mockedCreateDocument.mockImplementation(async (_userId, _workId, input) => ({
    id: "d-2",
    workId: "work-1",
    title: input.title,
    body: input.body,
    sourceName: input.sourceName ?? "",
    distributedAt: null,
    createdAt: "",
    updatedAt: "",
  }));
  mockedUpdateDocument.mockImplementation(async (_userId, _documentId, input) => ({
    id: "d-1",
    workId: "work-1",
    title: input.title,
    body: input.body,
    sourceName: input.sourceName ?? "",
    distributedAt: null,
    createdAt: "",
    updatedAt: "",
  }));
});

describe("extractChatActions", () => {
  it("novellm フェンスから操作を取り出し、本文からは取り除く", () => {
    const text = [
      "太郎の年齢を18歳に更新しました。",
      "",
      "```novellm",
      '{"actions":[{"type":"character.update","name":"太郎","fields":{"age":"18歳"}}]}',
      "```",
    ].join("\n");

    const parsed = extractChatActions(text);
    expect(parsed.text).toBe("太郎の年齢を18歳に更新しました。");
    expect(parsed.actions).toEqual([
      { type: "character.update", name: "太郎", fields: { age: "18歳" } },
    ]);
  });

  it("json フェンスと、表記ゆれ (type / changes / target) を吸収する", () => {
    const text = [
      "設定を追加しました。",
      "```json",
      '{"actions":[{"type":"character_add","target":"花子","changes":{"role":"幼なじみ"}}]}',
      "```",
    ].join("\n");

    const parsed = extractChatActions(text);
    expect(parsed.text).toBe("設定を追加しました。");
    expect(parsed.actions).toEqual([
      { type: "character.create", name: "花子", fields: { role: "幼なじみ" } },
    ]);
  });

  it("本文全体が操作 JSON の場合も受け付ける", () => {
    const parsed = extractChatActions(
      '{"actions":[{"type":"term.update","term":"魔力石","fields":{"description":"更新後"}}]}',
    );
    expect(parsed.text).toBe("");
    expect(parsed.actions).toHaveLength(1);
  });

  it("操作を含まないコードブロックや通常の返答はそのまま返す", () => {
    const text = '作例です。\n```json\n{"characters":[]}\n```';
    const parsed = extractChatActions(text);
    expect(parsed.actions).toEqual([]);
    expect(parsed.text).toBe(text);
  });

  it("数字の値と、文字列で書かれた別名を受け取れる", () => {
    const parsed = extractChatActions(
      '```novellm\n{"actions":[{"type":"character.update","name":"太郎","fields":{"age":18,"aliases":"タロー、たろ"}}]}\n```',
    );
    expect(parsed.actions).toEqual([
      {
        type: "character.update",
        name: "太郎",
        fields: { age: "18", aliases: ["タロー", "たろ"] },
      },
    ]);
  });

  it("解釈できなかった操作の件数を返す", () => {
    const parsed = extractChatActions(
      '```novellm\n{"actions":[{"type":"character.update"},{"type":"unknown.op"}]}\n```',
    );
    expect(parsed.actions).toEqual([]);
    expect(parsed.invalid).toBe(2);
  });

  it("上限を超える操作は切り捨てる", () => {
    const actions = Array.from({ length: 15 }, (_, index) => ({
      type: "term.create",
      term: `用語${index}`,
    }));
    const parsed = extractChatActions(`説明\n\`\`\`novellm\n${JSON.stringify({ actions })}\n\`\`\``);
    expect(parsed.actions).toHaveLength(10);
  });
});

describe("applyChatActions", () => {
  it("人物の更新は既存の値に変更分だけを重ねて保存する", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "太郎", fields: { age: "18歳" } },
    ]);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ ok: true, label: "人物「太郎」を更新" });
    expect(results[0]!.detail).toContain("年齢: 17歳 → 18歳");
    expect(mockedUpdateCharacter).toHaveBeenCalledWith("user-1", "c-1", {
      name: "太郎",
      kana: "タロウ",
      aliases: ["タロー"],
      color: null,
      role: "主人公",
      age: "18歳",
      appearance: "黒髪",
      personality: "勇敢",
      background: "村人",
      notes: "",
    });
  });

  it("別名でも対象の人物を解決できる", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "タロー", fields: { personality: "冷静" } },
    ]);
    expect(results[0]!.ok).toBe(true);
    expect(mockedUpdateCharacter).toHaveBeenCalledTimes(1);
  });

  it("存在しない対象は失敗として返し、他の操作は続行する", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "次郎", fields: { age: "20歳" } },
      { type: "term.update", term: "魔力石", fields: { description: "更新後" } },
    ]);

    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0]!.detail).toContain("見つかりません");
    expect(results[1]!.ok).toBe(true);
    expect(mockedUpdateTerm).toHaveBeenCalledWith("user-1", "t-1", {
      term: "魔力石",
      reading: "まりょくせき",
      category: "アイテム",
      description: "更新後",
      notes: "",
    });
  });

  it("名前の変更だけでも更新できる", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "太郎", newName: "太郎丸" },
    ]);
    expect(results[0]!.ok).toBe(true);
    expect(mockedUpdateCharacter).toHaveBeenCalledWith("user-1", "c-1", {
      name: "太郎丸",
      kana: "タロウ",
      aliases: ["タロー"],
      color: null,
      role: "主人公",
      age: "17歳",
      appearance: "黒髪",
      personality: "勇敢",
      background: "村人",
      notes: "",
    });
  });

  it("同名の人物は重複登録しない", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.create", name: "太郎", fields: { role: "主人公" } },
    ]);
    expect(results[0]!.ok).toBe(false);
    expect(mockedCreateCharacter).not.toHaveBeenCalled();
  });

  it("人物・用語・年表・設定資料をまとめて保存できる", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.create", name: "花子", fields: { role: "幼なじみ" } },
      { type: "term.create", term: "王都", fields: { description: "王国の中心" } },
      { type: "timeline.create", title: "旅立ち", fields: { dateLabel: "2年目" } },
      { type: "setting_document.create", title: "魔法体系", body: "魔力には属性がある。" },
    ]);

    expect(results.map((result) => result.ok)).toEqual([true, true, true, true]);
    expect(mockedCreateCharacter).toHaveBeenCalledWith("user-1", "work-1", {
      name: "花子",
      role: "幼なじみ",
    });
    expect(mockedCreateDocument).toHaveBeenCalledWith("user-1", "work-1", {
      title: "魔法体系",
      body: "魔力には属性がある。",
      sourceName: "AIチャット",
    });
  });

  it("設定資料の更新は本文を省略すると既存本文を保つ", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "setting_document.update", title: "世界観メモ", newTitle: "世界観設定" },
    ]);
    expect(results[0]!.ok).toBe(true);
    expect(mockedUpdateDocument).toHaveBeenCalledWith("user-1", "d-1", {
      title: "世界観設定",
      body: "王国は二つに分かれている。",
      sourceName: "AIチャット",
    });
  });

  it("変更内容が空の update は失敗させる", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "timeline.update", title: "開戦", fields: {} },
    ]);
    expect(results[0]!.ok).toBe(false);
    expect(mockedUpdateTimeline).not.toHaveBeenCalled();
  });

  it("summarizeChatActions は成功と失敗を1行ずつまとめる", () => {
    const summary = summarizeChatActions([
      { type: "character.update", label: "人物「太郎」を更新", ok: true, detail: "年齢: 17歳 → 18歳" },
      { type: "term.update", label: "用語「魔力石」を更新", ok: false, detail: "見つかりません" },
    ]);
    expect(summary).toBe(
      "・人物「太郎」を更新(年齢: 17歳 → 18歳)\n・用語「魔力石」を更新 … 見つかりません",
    );
  });
});
