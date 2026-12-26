import { describe, expect, it } from "vitest";
import {
  applyDistribution,
  filterUngrounded,
  headingContextBefore,
  normalizeDistribution,
  snapChunkEnd,
} from "./distribute";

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

  it("本名と別名で分かれた同一人物を統合する", () => {
    const plan = normalizeDistribution({
      characters: [
        { name: "水瀬澪", aliases: ["澪"], age: "17歳" },
        { name: "澪", personality: "無口" },
        { name: "水瀬 澪", role: "主人公" },
      ],
    });
    expect(plan.characters).toHaveLength(1);
    expect(plan.characters[0].age).toBe("17歳");
    expect(plan.characters[0].personality).toBe("無口");
    expect(plan.characters[0].role).toBe("主人公");
    expect(plan.characters[0].aliases).toContain("澪");
  });

  it("人物として出た名前は用語に重複させない", () => {
    const plan = normalizeDistribution({
      characters: [{ name: "水瀬澪", aliases: ["澪"] }],
      worldTerms: [
        { term: "澪" },
        { term: "星晶学園", category: "学校" },
        { term: "星晶学園", description: "魔法学校" },
      ],
    });
    expect(plan.worldTerms).toHaveLength(1);
    expect(plan.worldTerms[0].category).toBe("組織");
    expect(plan.worldTerms[0].description).toBe("魔法学校");
  });

  it("年表と表現の重複を落とす", () => {
    const plan = normalizeDistribution({
      timeline: [{ title: "開戦" }, { title: "開戦" }],
      expressions: [{ text: "月が溶ける" }, { text: "月が溶ける" }],
    });
    expect(plan.timeline).toHaveLength(1);
    expect(plan.expressions).toHaveLength(1);
  });
});

describe("filterUngrounded", () => {
  it("資料にない人物・用語・表現を落とし、別名で出た人物は残す", () => {
    const source =
      "水瀬澪は星晶学園の生徒。表現集:「月が溶けるような夜」。3年前に移住した。";
    const plan = normalizeDistribution({
      characters: [
        { name: "水瀬澪", aliases: ["澪"] },
        { name: "架空太郎" },
      ],
      worldTerms: [{ term: "星晶学園" }, { term: "存在しない国" }],
      timeline: [{ title: "移住", dateLabel: "3年前" }],
      expressions: [
        { text: "月が溶けるような夜" },
        { text: "星が砕ける朝" },
      ],
    });
    const filtered = filterUngrounded(plan, source);
    expect(filtered.characters.map((c) => c.name)).toEqual(["水瀬澪"]);
    expect(filtered.worldTerms.map((t) => t.term)).toEqual(["星晶学園"]);
    expect(filtered.timeline).toHaveLength(1);
    expect(filtered.expressions.map((e) => e.text)).toEqual([
      "月が溶けるような夜",
    ]);
  });
});

describe("snapChunkEnd / headingContextBefore", () => {
  it("分割位置を段落境界に寄せる", () => {
    const body = `${"あ".repeat(2000)}\n\n${"い".repeat(2000)}`;
    const end = snapChunkEnd(body, 0, 3000);
    expect(end).toBe(2002);
    expect(snapChunkEnd(body, end, 3000)).toBe(body.length);
  });

  it("境界がなければそのまま切る", () => {
    const body = "あ".repeat(5000);
    expect(snapChunkEnd(body, 0, 3000)).toBe(3000);
  });

  it("直前の見出しを拾う", () => {
    const body = "# 人物\n澪の説明\n# 世界観\n星晶の説明";
    expect(headingContextBefore(body, body.indexOf("星晶"))).toBe("# 世界観");
    expect(headingContextBefore(body, 0)).toBe("");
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
