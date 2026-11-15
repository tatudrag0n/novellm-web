import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { characters, users, works, worldTerms } from "@/lib/db/schema";
import {
  collectWorkTerms,
  createRubyPreset,
  deleteRubyPreset,
  ensureDefaultPresets,
  getRubyPreset,
  listRubyPresets,
  updateRubyPreset,
} from "./store";

// テスト専用の SQLite ファイルを使う（既存の byok/store.test.ts と同じ流儀）
const DB_PATH = `.data/test-ruby-store-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;

async function seedUser(userId: string): Promise<void> {
  const db = await getDb();
  await db.insert(users).values({ id: userId, email: `${userId}@example.com` });
}

describe("ensureDefaultPresets", () => {
  it("初期プリセットを4件作り、繰り返し呼んでも増えない", async () => {
    await seedUser("ruby-user-1");
    await ensureDefaultPresets("ruby-user-1");
    await ensureDefaultPresets("ruby-user-1");

    const presets = await listRubyPresets("ruby-user-1");
    expect(presets).toHaveLength(4);
    expect(presets[0]?.name).toBe("標準");
    expect(new Set(presets.map((preset) => preset.name))).toEqual(
      new Set([
        "標準",
        "なろう向け（漢字のみルビ＋ゴマ点）",
        "カクヨム向け（明示ルビのみ）",
        "英語カタカナルビ（英字にカタカナ）",
      ]),
    );
    const latin = presets.find((preset) => preset.name.includes("英語カタカナ"));
    expect(latin?.rubyStyle).toBe("latin");
    expect(latin?.emphStyle).toBe("none");
    // rulesJson が壊れていても既定値に戻る
    expect(latin?.rules.maxRubyLength).toBeGreaterThan(0);
  });
});

describe("listRubyPresets", () => {
  it("作品専用プリセットはその作品でだけ見え、共通プリセットは常に見える", async () => {
    const db = await getDb();
    await seedUser("ruby-user-2");
    await db.insert(works).values([
      { id: "ruby-work-2a", userId: "ruby-user-2", title: "作品A" },
      { id: "ruby-work-2b", userId: "ruby-user-2", title: "作品B" },
    ]);
    await ensureDefaultPresets("ruby-user-2");

    const scoped = await createRubyPreset("ruby-user-2", {
      name: "作品A専用",
      workId: "ruby-work-2a",
      rubyStyle: "all",
      emphStyle: "circle",
      rules: { dictionary: [{ surface: "世界観", ruby: "せかいかん" }] },
    });
    expect(scoped.workId).toBe("ruby-work-2a");

    const forA = await listRubyPresets("ruby-user-2", "ruby-work-2a");
    const forB = await listRubyPresets("ruby-user-2", "ruby-work-2b");
    expect(forA.map((preset) => preset.name)).toContain("作品A専用");
    expect(forB.map((preset) => preset.name)).not.toContain("作品A専用");
    expect(forB).toHaveLength(4);
  });

  it("他人の作品を指定すると拒否する", async () => {
    await seedUser("ruby-user-3");
    await expect(listRubyPresets("ruby-user-3", "not-owned-work")).rejects.toThrow(
      "作品が見つかりません",
    );
  });
});

describe("updateRubyPreset", () => {
  it("ルールを部分更新し、rulesJson に保存される", async () => {
    await seedUser("ruby-user-4");
    await ensureDefaultPresets("ruby-user-4");
    const [standard] = await listRubyPresets("ruby-user-4");
    expect(standard).toBeDefined();
    if (!standard) return;

    const updated = await updateRubyPreset("ruby-user-4", standard.id, {
      name: "標準（改）",
      emphStyle: "open",
      rules: { emphWords: ["しかし"], maxRubyLength: 5 },
    });
    expect(updated.name).toBe("標準（改）");
    expect(updated.emphStyle).toBe("open");
    expect(updated.rules.emphWords).toEqual(["しかし"]);
    expect(updated.rules.maxRubyLength).toBe(5);
    // 辞書は部分更新で消えない
    expect(updated.rules.dictionary.length).toBe(standard.rules.dictionary.length);

    const reloaded = await getRubyPreset("ruby-user-4", standard.id);
    expect(reloaded?.rules.emphWords).toEqual(["しかし"]);
  });

  it("存在しない id はエラー", async () => {
    await seedUser("ruby-user-5");
    await expect(updateRubyPreset("ruby-user-5", "missing", { name: "x" })).rejects.toThrow(
      "プリセットが見つかりません",
    );
  });
});

describe("collectWorkTerms", () => {
  it("世界観用語と人物名の読みを辞書として集める", async () => {
    const db = await getDb();
    await seedUser("ruby-user-6");
    await db.insert(works).values({ id: "ruby-work-6", userId: "ruby-user-6", title: "作品" });
    await db.insert(worldTerms).values([
      { id: "term-1", workId: "ruby-work-6", term: "魔導書", reading: "まどうしょ" },
      { id: "term-2", workId: "ruby-work-6", term: "読み無し", reading: "" },
    ]);
    await db.insert(characters).values([
      { id: "char-1", workId: "ruby-work-6", name: "アカネ", kana: "あかね" },
      { id: "char-2", workId: "ruby-work-6", name: "名無し", kana: "" },
    ]);

    const terms = await collectWorkTerms("ruby-work-6", "ruby-user-6");
    expect(terms).toEqual([
      { surface: "魔導書", ruby: "まどうしょ" },
      { surface: "アカネ", ruby: "あかね" },
    ]);
  });
});

describe("deleteRubyPreset", () => {
  it("削除すると一覧から消える", async () => {
    await seedUser("ruby-user-7");
    await ensureDefaultPresets("ruby-user-7");
    const [target] = await listRubyPresets("ruby-user-7");
    expect(target).toBeDefined();
    if (!target) return;

    await deleteRubyPreset("ruby-user-7", target.id);
    const remaining = await listRubyPresets("ruby-user-7");
    expect(remaining).toHaveLength(3);
    expect(remaining.map((preset) => preset.id)).not.toContain(target.id);
  });
});
