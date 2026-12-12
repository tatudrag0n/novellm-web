import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/characters/store", () => ({
  listCharacters: vi.fn(),
  createCharacter: vi.fn(),
  updateCharacter: vi.fn(),
  deleteCharacter: vi.fn(),
}));
vi.mock("@/lib/world/store", () => ({
  listTerms: vi.fn(),
  createTerm: vi.fn(),
  updateTerm: vi.fn(),
  deleteTerm: vi.fn(),
  listTimeline: vi.fn(),
  createTimelinePoint: vi.fn(),
  updateTimelinePoint: vi.fn(),
  deleteTimelinePoint: vi.fn(),
}));
vi.mock("@/lib/settings/store", () => ({
  listSettingDocuments: vi.fn(),
  createSettingDocument: vi.fn(),
  updateSettingDocument: vi.fn(),
  deleteSettingDocument: vi.fn(),
}));
vi.mock("@/lib/works/store", () => ({
  getWork: vi.fn(),
  createWork: vi.fn(),
  updateWork: vi.fn(),
  deleteWork: vi.fn(),
  listUnits: vi.fn(),
  createUnit: vi.fn(),
  updateUnitTitle: vi.fn(),
  moveUnit: vi.fn(),
  deleteUnit: vi.fn(),
  getDoc: vi.fn(),
  saveDoc: vi.fn(),
  listRevisions: vi.fn(),
  restoreRevision: vi.fn(),
}));
vi.mock("@/lib/expressions/store", () => ({
  listExpressions: vi.fn(),
  createExpression: vi.fn(),
  updateExpression: vi.fn(),
  deleteExpression: vi.fn(),
}));
vi.mock("@/lib/ruby/store", () => ({
  listRubyPresets: vi.fn(),
  createRubyPreset: vi.fn(),
  updateRubyPreset: vi.fn(),
  deleteRubyPreset: vi.fn(),
}));
vi.mock("@/lib/layout/repository", () => ({
  getWorkLayout: vi.fn(),
  saveWorkLayout: vi.fn(),
}));
vi.mock("@/lib/images/store", () => ({
  listImagesForWork: vi.fn(),
  deleteWorkImage: vi.fn(),
}));
vi.mock("@/lib/billing/store", () => ({
  getEffectivePlan: vi.fn(),
  planLimits: vi.fn(() => ({ works: null, revisions: null })),
  countWorks: vi.fn(),
}));
vi.mock("./action-backup", () => ({
  createAiBackup: vi.fn(),
  listAiBackups: vi.fn(),
  restoreAiBackup: vi.fn(),
}));

import { deleteCharacter, listCharacters, updateCharacter } from "@/lib/characters/store";
import { createExpression, deleteExpression, listExpressions } from "@/lib/expressions/store";
import { deleteRubyPreset, listRubyPresets } from "@/lib/ruby/store";
import { createUnit, deleteUnit, getDoc, listUnits, saveDoc } from "@/lib/works/store";
import { createAiBackup, listAiBackups, restoreAiBackup } from "./action-backup";
import { applyChatActions, extractChatActions, isDestructiveAction } from "./chat-actions";

const mockedListCharacters = vi.mocked(listCharacters);
const mockedDeleteCharacter = vi.mocked(deleteCharacter);
const mockedUpdateCharacter = vi.mocked(updateCharacter);
const mockedListUnits = vi.mocked(listUnits);
const mockedCreateUnit = vi.mocked(createUnit);
const mockedDeleteUnit = vi.mocked(deleteUnit);
const mockedGetDoc = vi.mocked(getDoc);
const mockedSaveDoc = vi.mocked(saveDoc);
const mockedListExpressions = vi.mocked(listExpressions);
const mockedCreateExpression = vi.mocked(createExpression);
const mockedDeleteExpression = vi.mocked(deleteExpression);
const mockedListRubyPresets = vi.mocked(listRubyPresets);
const mockedDeleteRubyPreset = vi.mocked(deleteRubyPreset);
const mockedCreateBackup = vi.mocked(createAiBackup);
const mockedListBackups = vi.mocked(listAiBackups);
const mockedRestoreBackup = vi.mocked(restoreAiBackup);

const taro = {
  id: "c-1",
  workId: "work-1",
  name: "太郎",
  kana: "タロウ",
  aliases: [],
  color: null,
  role: "主人公",
  age: "17歳",
  appearance: "",
  personality: "",
  background: "",
  notes: "",
  isActive: true,
  createdAt: "",
  updatedAt: "",
};

const unit1 = {
  id: "u-1",
  parentId: null,
  kind: "episode" as const,
  title: "第1話",
  sortKey: "10",
  charCount: 100,
  docExists: true,
  visibility: "private" as const,
  publishedAt: null,
  publishAt: null,
  updatedAt: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedListCharacters.mockResolvedValue([{ ...taro }]);
  mockedListUnits.mockResolvedValue([{ ...unit1 }]);
  mockedListExpressions.mockResolvedValue([]);
  mockedCreateBackup.mockResolvedValue({
    id: "backup-1",
    workId: "work-1",
    label: "auto",
    reason: "auto",
    summary: { works: 1, units: 1, characters: 1, worldTerms: 0, timelinePoints: 0, expressions: 0, settingDocuments: 0 },
    imageCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  mockedListBackups.mockResolvedValue([
    {
      id: "backup-1",
      workId: "work-1",
      label: "AI操作の前に自動保存",
      reason: "auto",
      summary: { works: 1, units: 1, characters: 1, worldTerms: 0, timelinePoints: 0, expressions: 0, settingDocuments: 0 },
      imageCount: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]);
  mockedRestoreBackup.mockResolvedValue({
    workId: "work-1",
    imported: 1,
    failed: [],
    restoredImages: 0,
    safetyBackupId: "backup-2",
  });
  mockedGetDoc.mockResolvedValue(null);
  mockedSaveDoc.mockImplementation(async (_userId, _unitId, docJson) => ({
    docJson,
    plainText: "x",
    charCount: 42,
    updatedAt: "",
  }));
});

describe("isDestructiveAction", () => {
  it("削除・置き換え・復元を破壊的と判定する", () => {
    expect(isDestructiveAction({ type: "character.delete", name: "太郎" })).toBe(true);
    expect(isDestructiveAction({ type: "doc.set", unitTitle: "第1話", text: "x" })).toBe(true);
    expect(isDestructiveAction({ type: "doc.set", unitTitle: "第1話", text: "x", mode: "append" })).toBe(false);
    expect(isDestructiveAction({ type: "character.create", name: "花子" })).toBe(false);
    expect(isDestructiveAction({ type: "undo" })).toBe(false);
  });
});

describe("applyChatActions (extended)", () => {
  it("削除の前に自動バックアップを取り、結果に backupId を付ける", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.delete", name: "太郎" },
    ]);
    expect(mockedCreateBackup).toHaveBeenCalledTimes(1);
    expect(mockedDeleteCharacter).toHaveBeenCalledWith("user-1", "c-1");
    expect(results[0]).toMatchObject({ type: "backup.create", ok: true, backupId: "backup-1" });
    expect(results[1]).toMatchObject({ type: "character.delete", ok: true, backupId: "backup-1" });
  });

  it("同名の人物が複数いても characterId で狙った方だけ削除できる", async () => {
    mockedListCharacters.mockResolvedValue([{ ...taro }, { ...taro, id: "c-2" }]);
    const byName = await applyChatActions("user-1", "work-1", [
      { type: "character.delete", name: "太郎" },
    ]);
    expect(byName.at(-1)).toMatchObject({ type: "character.delete", ok: false });
    expect(mockedDeleteCharacter).not.toHaveBeenCalled();

    const byId = await applyChatActions("user-1", "work-1", [
      { type: "character.delete", name: "太郎", characterId: "c-2" },
    ]);
    expect(mockedDeleteCharacter).toHaveBeenCalledWith("user-1", "c-2");
    expect(byId.at(-1)).toMatchObject({ type: "character.delete", ok: true });
  });

  it("存在しない characterId は失敗し、削除しない", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.delete", name: "太郎", characterId: "nope" },
    ]);
    expect(results.at(-1)).toMatchObject({ type: "character.delete", ok: false });
    expect(results.at(-1)!.detail).toContain("ID");
    expect(mockedDeleteCharacter).not.toHaveBeenCalled();
  });

  it("characterId で更新すると同名の別人には触れない", async () => {
    mockedListCharacters.mockResolvedValue([{ ...taro }, { ...taro, id: "c-2" }]);
    mockedUpdateCharacter.mockImplementation(async (_userId, id, input) => ({ ...taro, id, ...input }) as never);
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "太郎", characterId: "c-2", fields: { age: "18歳" } },
    ]);
    expect(results.at(-1)).toMatchObject({ type: "character.update", ok: true });
    expect(mockedUpdateCharacter).toHaveBeenCalledWith("user-1", "c-2", expect.objectContaining({ age: "18歳" }));
  });

  it("同名の話が複数あっても unitId で狙った方だけ削除・本文保存できる", async () => {
    mockedListUnits.mockResolvedValue([{ ...unit1 }, { ...unit1, id: "u-2" }]);
    const byTitle = await applyChatActions("user-1", "work-1", [
      { type: "unit.delete", title: "第1話" },
    ]);
    expect(byTitle.at(-1)).toMatchObject({ type: "unit.delete", ok: false });
    expect(mockedDeleteUnit).not.toHaveBeenCalled();

    const byId = await applyChatActions("user-1", "work-1", [
      { type: "unit.delete", title: "第1話", unitId: "u-2" },
    ]);
    expect(mockedDeleteUnit).toHaveBeenCalledWith("user-1", "u-2");
    expect(byId.at(-1)).toMatchObject({ type: "unit.delete", ok: true });

    const docResult = await applyChatActions("user-1", "work-1", [
      { type: "doc.set", unitTitle: "第1話", unitId: "u-2", text: "本文" },
    ]);
    expect(docResult.at(-1)).toMatchObject({ type: "doc.set", ok: true });
    expect(mockedSaveDoc.mock.calls.at(-1)![1]).toBe("u-2");
  });

  it("同じ表現が複数あっても expressionId で狙った方だけ削除できる", async () => {
    const expression = {
      id: "e-1",
      workId: "work-1",
      text: "心臓が跳ねた",
      type: "emotion" as const,
      intensity: 3,
      emotionTags: [],
      sceneTags: [],
      usageConditions: "",
      avoidConditions: "",
      sourceMemo: "",
      isFixed: false,
      targetCharIds: [],
      usageCount: 0,
      createdAt: "",
      updatedAt: "",
    };
    mockedListExpressions.mockResolvedValue([expression, { ...expression, id: "e-2" }]);
    const results = await applyChatActions("user-1", "work-1", [
      { type: "expression.delete", text: "心臓が跳ねた", expressionId: "e-2" },
    ]);
    expect(mockedDeleteExpression).toHaveBeenCalledWith("user-1", "e-2");
    expect(results.at(-1)).toMatchObject({ type: "expression.delete", ok: true });
  });

  it("同名プリセットが複数あっても presetId で狙った方だけ削除できる", async () => {
    const preset = {
      id: "p-1",
      userId: "user-1",
      workId: "work-1",
      name: "標準",
      rubyStyle: "kanji" as const,
      emphStyle: "dot" as const,
      rules: { dictionary: [], emphWords: [], maxRubyLength: 0 },
      createdAt: "",
      updatedAt: "",
    };
    mockedListRubyPresets.mockResolvedValue([preset, { ...preset, id: "p-2" }]);
    const results = await applyChatActions("user-1", "work-1", [
      { type: "ruby_preset.delete", name: "標準", presetId: "p-2" },
    ]);
    expect(mockedDeleteRubyPreset).toHaveBeenCalledWith("user-1", "p-2");
    expect(results.at(-1)).toMatchObject({ type: "ruby_preset.delete", ok: true });
  });

  it("バックアップに失敗したら削除を実行しない", async () => {
    mockedCreateBackup.mockRejectedValue(new Error("db error"));
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.delete", name: "太郎" },
      { type: "unit.create", kind: "episode", title: "第2話" },
    ]);
    expect(mockedDeleteCharacter).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({ type: "character.delete", ok: false });
    expect(results[0]!.detail).toContain("バックアップに失敗");
    // 非破壊的な操作は続行される
    expect(mockedCreateUnit).toHaveBeenCalled();
    expect(results[1]).toMatchObject({ type: "unit.create", ok: true });
  });

  it("doc.set は平文を doc JSON にして ai_adopt で保存する", async () => {
    const results = await applyChatActions("user-1", "work-1", [
      { type: "doc.set", unitTitle: "第1話", text: "新しい本文\n二行目" },
    ]);
    expect(results.at(-1)).toMatchObject({ type: "doc.set", ok: true });
    const call = mockedSaveDoc.mock.calls[0]!;
    expect(call[1]).toBe("u-1");
    expect(call[3]).toBe("ai_adopt");
    const doc = JSON.parse(call[2]) as { type: string; content: unknown[] };
    expect(doc.type).toBe("doc");
    expect(doc.content).toHaveLength(2);
  });

  it("unit.delete は子チェック等のストアのエラーをそのまま伝える", async () => {
    mockedDeleteUnit.mockRejectedValue(new Error("下位の章・話があるため削除できません"));
    const results = await applyChatActions("user-1", "work-1", [
      { type: "unit.delete", title: "第1話" },
    ]);
    expect(results.at(-1)).toMatchObject({ ok: false });
    expect(results.at(-1)!.detail).toContain("下位の章・話");
  });

  it("expression.create は重複を弾き、新規は保存する", async () => {
    mockedCreateExpression.mockImplementation(async (_u, _w, input) => ({
      id: "e-1",
      workId: "work-1",
      text: input.text,
      type: input.type,
      intensity: input.intensity ?? 3,
      emotionTags: [],
      sceneTags: [],
      usageConditions: "",
      avoidConditions: "",
      targetCharIds: [],
      sourceMemo: "",
      isFixed: false,
      createdAt: "",
      updatedAt: "",
      usageCount: 0,
    }));
    const results = await applyChatActions("user-1", "work-1", [
      { type: "expression.create", text: "心臓が跳ねた", fields: { type: "emotion", intensity: 4 } },
    ]);
    expect(results[0]).toMatchObject({ type: "expression.create", ok: true });
    expect(mockedCreateExpression).toHaveBeenCalledWith(
      "user-1",
      "work-1",
      expect.objectContaining({ text: "心臓が跳ねた", type: "emotion", intensity: 4 }),
    );
  });

  it("undo は最新のバックアップを復元する", async () => {
    const results = await applyChatActions("user-1", "work-1", [{ type: "undo" }]);
    expect(mockedRestoreBackup).toHaveBeenCalledWith("user-1", "backup-1");
    expect(results[0]).toMatchObject({ type: "undo", ok: true });
  });

  it("clear で項目を空にできる", async () => {
    const { updateCharacter } = await import("@/lib/characters/store");
    vi.mocked(updateCharacter).mockImplementation(async (_u, _id, input) => ({ ...taro, ...input, name: input.name }));
    const results = await applyChatActions("user-1", "work-1", [
      { type: "character.update", name: "太郎", clear: ["age"] },
    ]);
    expect(results[0]).toMatchObject({ ok: true });
    expect(vi.mocked(updateCharacter)).toHaveBeenCalledWith(
      "user-1",
      "c-1",
      expect.objectContaining({ age: "" }),
    );
  });
});

describe("extractChatActions (extended)", () => {
  it("新しい操作タイプと snake_case を吸収する", () => {
    const parsed = extractChatActions(
      '```novellm\n{"actions":[{"type":"doc.set","unit_title":"第1話","text":"本文","mode":"append"},{"type":"backup.restore","backup_id":"abc"}]}\n```',
    );
    expect(parsed.actions).toEqual([
      { type: "doc.set", unitTitle: "第1話", text: "本文", mode: "append" },
      { type: "backup.restore", backupId: "abc" },
    ]);
  });
});
