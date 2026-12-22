import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, callTextProvider: vi.fn() };
});
vi.mock("./system-provider", () => ({ resolveTextProvider: vi.fn() }));
vi.mock("./quota", () => ({ recordAiUsage: vi.fn() }));
vi.mock("@/lib/billing/store", () => ({ getEffectivePlan: vi.fn() }));
vi.mock("@/lib/works/store", () => ({ getDoc: vi.fn(), getUnitWorkId: vi.fn() }));
vi.mock("@/lib/characters/store", () => ({ listCharactersForWork: vi.fn() }));
vi.mock("@/lib/world/store", () => ({ listTermsForWork: vi.fn() }));

import { callTextProvider, ClientCallRequiredError } from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { getEffectivePlan } from "@/lib/billing/store";
import { getDoc, getUnitWorkId } from "@/lib/works/store";
import { listCharactersForWork } from "@/lib/characters/store";
import { listTermsForWork } from "@/lib/world/store";
import {
  buildCharactersBlock,
  buildWorldBlock,
  GENERATE_CONTEXT_CHARS,
  GENERATE_MAX_CHARACTERS,
  GENERATE_MAX_TERMS,
  normalizeGeneratedText,
  runGenerate,
} from "./generate";
import { generateUser, GENERATE_LENGTH_TARGETS, GENERATE_SYSTEM } from "./prompts";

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

function characterRow(name: string, kana = "", role = "") {
  return {
    id: `char-${name}`,
    workId: "work-1",
    name,
    kana,
    aliases: [],
    color: null,
    role,
    age: "",
    appearance: "",
    personality: "",
    background: "",
    notes: "",
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function worldTermRow(term: string, reading = "", description = "") {
  return {
    id: `term-${term}`,
    workId: "work-1",
    term,
    reading,
    category: "",
    description,
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const mockedCallText = vi.mocked(callTextProvider);
const mockedResolveProvider = vi.mocked(resolveTextProvider);
const mockedRecordUsage = vi.mocked(recordAiUsage);
const mockedPlan = vi.mocked(getEffectivePlan);
const mockedGetDoc = vi.mocked(getDoc);
const mockedGetUnitWorkId = vi.mocked(getUnitWorkId);
const mockedListCharacters = vi.mocked(listCharactersForWork);
const mockedListTerms = vi.mocked(listTermsForWork);

beforeEach(() => {
  vi.clearAllMocks();
  mockedPlan.mockResolvedValue("light");
  mockedResolveProvider.mockResolvedValue(makeProvider() as never);
  mockedCallText.mockResolvedValue({
    text: "彼女は振り返った。",
    usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.01 },
  });
  mockedGetDoc.mockResolvedValue({
    docJson: "{}",
    plainText: "これまでの本文。",
    charCount: 8,
    updatedAt: "2026-01-01T00:00:00.000Z",
  } as never);
  mockedGetUnitWorkId.mockResolvedValue("work-1");
  mockedListCharacters.mockResolvedValue([] as never);
  mockedListTerms.mockResolvedValue([] as never);
});

describe("generateUser", () => {
  it("引数2つでは従来と同じ出力になる(後方互換)", () => {
    expect(generateUser("これまでの本文。", "続きを書いて")).toBe(
      "# これまでの本文(末尾)\nこれまでの本文。\n\n# 指示\n続きを書いて",
    );
  });

  it("本文が空ならその旨を書く", () => {
    expect(generateUser("", "書き出して")).toContain("(まだ本文がありません)");
  });

  it("空のオプションは従来と同じ出力になる", () => {
    expect(generateUser("本文", "指示", {})).toBe(generateUser("本文", "指示"));
  });

  it("mode=continue で続きを書くための条件が入る", () => {
    const prompt = generateUser("本文", "指示", { mode: "continue" });
    expect(prompt).toContain("直前の文と自然につながる");
    expect(prompt).toContain("繰り返しを避ける");
    expect(prompt).toContain("本文に無い設定");
  });

  it("mode=scene で場面転換の条件が入る", () => {
    const prompt = generateUser("本文", "指示", { mode: "scene" });
    expect(prompt).toContain("新しい場面");
    expect(prompt).not.toContain("直前の文と自然につながる");
  });

  it("length に応じた目安文字数が入る", () => {
    expect(generateUser("本文", "指示", { length: "short" })).toContain(
      `約 ${GENERATE_LENGTH_TARGETS.short} 文字`,
    );
    expect(generateUser("本文", "指示", { length: "normal" })).toContain(
      `約 ${GENERATE_LENGTH_TARGETS.normal} 文字`,
    );
    expect(generateUser("本文", "指示", { length: "long" })).toContain(
      `約 ${GENERATE_LENGTH_TARGETS.long} 文字`,
    );
    expect(GENERATE_LENGTH_TARGETS.long).toBe(1600);
  });

  it("contextBlocks を設定セクションとして差し込む", () => {
    const prompt = generateUser("本文", "指示", {
      contextBlocks: {
        characters: "- 澪(みお): 主人公",
        world: "- 星晶(せいしょう): 魔力の結晶",
        style: "三人称・過去形",
      },
    });
    expect(prompt).toContain("# 作品の設定(次の設定に矛盾しないこと)");
    expect(prompt).toContain("## 人物\n- 澪(みお): 主人公");
    expect(prompt).toContain("## 世界観・用語\n- 星晶(せいしょう): 魔力の結晶");
    expect(prompt).toContain("## 文体\n三人称・過去形");
    // 既存の見出しは残る
    expect(prompt).toContain("# これまでの本文(末尾)\n本文");
    expect(prompt).toContain("# 指示\n指示");
  });

  it("空の contextBlocks はセクションを作らない", () => {
    const prompt = generateUser("本文", "指示", { contextBlocks: { characters: "  " } });
    expect(prompt).not.toContain("# 作品の設定");
    expect(prompt).toBe(generateUser("本文", "指示"));
  });
});

describe("buildCharactersBlock / buildWorldBlock", () => {
  it("名前・読み・役割を箇条書きにする", () => {
    expect(buildCharactersBlock([characterRow("澪", "みお", "主人公")])).toBe(
      "- 澪(みお): 主人公",
    );
    expect(buildCharactersBlock([characterRow("澪")])).toBe("- 澪");
  });

  it("無効な人物と空の名前は除く", () => {
    const rows = [
      characterRow("澪", "みお", "主人公"),
      { ...characterRow("旧キャラ"), isActive: false },
      characterRow(""),
    ];
    expect(buildCharactersBlock(rows)).toBe("- 澪(みお): 主人公");
  });

  it("人物は最大 20 件まで", () => {
    const rows = Array.from({ length: 25 }, (_, i) => characterRow(`人物${i}`));
    expect(buildCharactersBlock(rows).split("\n")).toHaveLength(GENERATE_MAX_CHARACTERS);
  });

  it("用語は最大 30 件まで", () => {
    const rows = Array.from({ length: 35 }, (_, i) => worldTermRow(`用語${i}`));
    expect(buildWorldBlock(rows).split("\n")).toHaveLength(GENERATE_MAX_TERMS);
  });

  it("用語・読み・説明を箇条書きにする", () => {
    expect(buildWorldBlock([worldTermRow("星晶", "せいしょう", "魔力の結晶")])).toBe(
      "- 星晶(せいしょう): 魔力の結晶",
    );
  });

  it("文字数上限を超えない", () => {
    const rows = Array.from({ length: 20 }, (_, i) =>
      characterRow(`人物${i}`, "", "あ".repeat(200)),
    );
    expect(buildCharactersBlock(rows).length).toBeLessThanOrEqual(1200);
  });
});

describe("normalizeGeneratedText", () => {
  it("コードフェンスを剥がす", () => {
    expect(normalizeGeneratedText("```\n彼は走った。\n```")).toBe("彼は走った。");
    expect(normalizeGeneratedText("```text\n彼は走った。\n```")).toBe("彼は走った。");
  });

  it("改行コードを LF に揃え、前後の空白を落とす", () => {
    expect(normalizeGeneratedText("\n\n一行目。\r\n二行目。\n\n")).toBe("一行目。\n二行目。");
  });

  it("フェンスの無い本文はそのまま返す", () => {
    expect(normalizeGeneratedText("彼は走った。")).toBe("彼は走った。");
  });

  it("空文字は空文字のまま", () => {
    expect(normalizeGeneratedText("")).toBe("");
    expect(normalizeGeneratedText("   \n ")).toBe("");
  });

  it("先頭のラベル行を落とす", () => {
    expect(normalizeGeneratedText("続き: 彼は走った。")).toBe("彼は走った。");
  });
});

describe("runGenerate", () => {
  it("既定では本文末尾を文脈にし、人物・用語は参照しない", async () => {
    const result = await runGenerate("user-1", {
      unitId: "unit-1",
      instruction: "  続きを書いて  ",
    });

    expect(result).toEqual({ text: "彼女は振り返った。", provider: "OpenAI", model: "gpt-test" });
    expect(mockedListCharacters).not.toHaveBeenCalled();
    expect(mockedListTerms).not.toHaveBeenCalled();
    const call = mockedCallText.mock.calls[0][0];
    expect(call.system).toBe(GENERATE_SYSTEM);
    expect(call.user).toContain("# これまでの本文(末尾)\nこれまでの本文。");
    expect(call.user).toContain("# 指示\n続きを書いて");
    expect(call.user).not.toContain("## 人物");
    expect(call.maxTokens).toBe(8000);
    expect(mockedRecordUsage).toHaveBeenCalledWith("user-1", {
      textTokens: 15,
      costUsd: 0.01,
    });
  });

  it("文脈は本文末尾 6000 文字まで", async () => {
    const long = `${"あ".repeat(1000)}${"い".repeat(GENERATE_CONTEXT_CHARS)}`;
    mockedGetDoc.mockResolvedValue({
      docJson: "{}",
      plainText: long,
      charCount: long.length,
      updatedAt: "2026-01-01T00:00:00.000Z",
    } as never);

    await runGenerate("user-1", { unitId: "unit-1", instruction: "続き" });
    const user = mockedCallText.mock.calls[0][0].user;
    expect(user).not.toContain("あ");
    expect(user).toContain("い".repeat(GENERATE_CONTEXT_CHARS));
  });

  it("mode と length がプロンプトに反映される", async () => {
    await runGenerate("user-1", {
      unitId: "unit-1",
      instruction: "場面を書いて",
      mode: "scene",
      length: "long",
    });
    const user = mockedCallText.mock.calls[0][0].user;
    expect(user).toContain("新しい場面");
    expect(user).toContain(`約 ${GENERATE_LENGTH_TARGETS.long} 文字`);
  });

  it("useContext=true で人物と世界観用語を文脈に入れる", async () => {
    mockedListCharacters.mockResolvedValue([
      characterRow("澪", "みお", "主人公"),
      characterRow("朔", "さく", "幼馴染"),
    ] as never);
    mockedListTerms.mockResolvedValue([
      worldTermRow("星晶", "せいしょう", "魔力の結晶"),
    ] as never);

    await runGenerate("user-1", { unitId: "unit-1", instruction: "続き", useContext: true });

    expect(mockedGetUnitWorkId).toHaveBeenCalledWith("user-1", "unit-1");
    expect(mockedListCharacters).toHaveBeenCalledWith("work-1");
    expect(mockedListTerms).toHaveBeenCalledWith("work-1");
    const user = mockedCallText.mock.calls[0][0].user;
    expect(user).toContain("## 人物\n- 澪(みお): 主人公\n- 朔(さく): 幼馴染");
    expect(user).toContain("## 世界観・用語\n- 星晶(せいしょう): 魔力の結晶");
    expect(user).toContain("矛盾しないこと");
  });

  it("useContext=true でも設定が空なら設定セクションを作らない", async () => {
    await runGenerate("user-1", { unitId: "unit-1", instruction: "続き", useContext: true });
    const user = mockedCallText.mock.calls[0][0].user;
    expect(user).not.toContain("# 作品の設定");
  });

  it("clientText があれば AI を呼ばずに正規化して返す", async () => {
    const result = await runGenerate("user-1", {
      unitId: "unit-1",
      instruction: "続き",
      clientText: "```\nクライアント生成。\n```",
    });
    expect(result.text).toBe("クライアント生成。");
    expect(mockedCallText).not.toHaveBeenCalled();
    expect(mockedRecordUsage).not.toHaveBeenCalled();
  });

  it("クライアント実行プロバイダーは ClientCallRequiredError を投げ、プロンプトを載せる", async () => {
    mockedResolveProvider.mockResolvedValue(
      makeProvider({ baseUrl: "https://sarashina.example.com/v1" }) as never,
    );
    mockedListCharacters.mockResolvedValue([characterRow("澪", "みお", "主人公")] as never);

    const error = await runGenerate("user-1", {
      unitId: "unit-1",
      instruction: "続き",
      useContext: true,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ClientCallRequiredError);
    const data = (error as ClientCallRequiredError).data;
    expect(data.provider.model).toBe("gpt-test");
    expect(data.system).toBe(GENERATE_SYSTEM);
    expect(data.maxTokens).toBe(8000);
    expect(data.user).toContain("- 澪(みお): 主人公");
    expect(mockedCallText).not.toHaveBeenCalled();
  });

  it("プロバイダーが無ければエラー", async () => {
    mockedResolveProvider.mockResolvedValue(null as never);
    await expect(runGenerate("user-1", { unitId: "unit-1", instruction: "続き" })).rejects.toThrow(
      "AI が利用できません",
    );
  });

  it("空の指示はエラー", async () => {
    await expect(runGenerate("user-1", { unitId: "unit-1", instruction: "  " })).rejects.toThrow(
      "指示を入力してください",
    );
  });
});
