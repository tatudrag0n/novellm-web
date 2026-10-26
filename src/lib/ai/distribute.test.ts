import { describe, expect, it } from "vitest";
import { applyDistribution, normalizeDistribution } from "./distribute";

// テストごとに新しい SQLite ファイルを使う(スキーマ変更の影響を受けない)
const DB_PATH = `.data/test-distribute-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;

describe("normalizeDistribution", () => {
  it("空の入力は空の計画になる", () => {
    expect(normalizeDistribution(null)).toEqual({
      characters: [],
      worldTerms: [],
      timeline: [],
      expressions: [],
    });
  });

  it("必須項目が空のものは捨て、前後の空白を除く", () => {
    const plan = normalizeDistribution({
      characters: [{ name: "" }, { name: " 澪 " }],
      worldTerms: [{ term: "" }],
      timeline: [{ title: " 開戦 " }],
      expressions: [{ text: "" }],
    });
    expect(plan.characters.map((c) => c.name)).toEqual(["澪"]);
    expect(plan.worldTerms).toEqual([]);
    expect(plan.timeline.map((t) => t.title)).toEqual(["開戦"]);
    expect(plan.expressions).toEqual([]);
  });

  it("表現の種類と強度を正規化する", () => {
    const plan = normalizeDistribution({
      expressions: [
        { text: "月が溶ける", type: "比喩", intensity: 9 },
        { text: "息を呑む", type: "unknown", intensity: -3 },
      ],
    });
    expect(plan.expressions[0].type).toBe("metaphor");
    expect(plan.expressions[0].intensity).toBe(5);
    expect(plan.expressions[1].type).toBe("other");
    expect(plan.expressions[1].intensity).toBe(1);
  });

  it("件数の上限を超えない", () => {
    const plan = normalizeDistribution({
      worldTerms: Array.from({ length: 100 }, (_, i) => ({ term: `用語${i}` })),
    });
    expect(plan.worldTerms).toHaveLength(60);
  });
});

describe("applyDistribution", () => {
  it("保存し、2 回目は重複をスキップする", async () => {
    const { getDb } = await import("@/lib/db");
    const { users, works, characters, worldTerms } = await import("@/lib/db/schema");
    const db = await getDb();

    const userId = crypto.randomUUID();
    const workId = crypto.randomUUID();
    await db.insert(users).values({ id: userId, email: `${userId}@test.local` });
    await db.insert(works).values({ id: workId, userId, title: "test" });

    const plan = {
      characters: [
        {
          name: "澪",
          kana: "みお",
          role: "主人公",
          age: "",
          appearance: "",
          personality: "",
          background: "",
          aliases: [],
          notes: "",
        },
      ],
      worldTerms: [{ term: "星晶", reading: "せいしょう", category: "", description: "", notes: "" }],
      timeline: [],
      expressions: [],
    };

    const first = await applyDistribution(userId, workId, plan);
    expect(first.characters).toBe(1);
    expect(first.worldTerms).toBe(1);

    const second = await applyDistribution(userId, workId, plan);
    expect(second.characters).toBe(0);
    expect(second.worldTerms).toBe(0);
    expect(second.skipped).toBe(2);

    const charRows = await db.select().from(characters);
    const termRows = await db.select().from(worldTerms);
    expect(charRows.filter((c) => c.workId === workId)).toHaveLength(1);
    expect(termRows.filter((t) => t.workId === workId)).toHaveLength(1);
  });
});
