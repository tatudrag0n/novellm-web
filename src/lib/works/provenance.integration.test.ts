import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createUnit, createWork, saveDoc } from "./store";
import { getWorkProvenance, loadProvenanceSegments } from "./provenance";
import { paragraphHash } from "./provenance-core";
import {
  getPublicUnitDoc,
  getPublicWork,
  listPublicWorks,
  updateWorkPublishing,
} from "./publishing";

// DB を使うテストは専用の SQLite ファイルで動かす(他の integration test と同じ流儀)
process.env.SQLITE_PATH = `.data/test-provenance-${crypto.randomUUID()}.db`;

const USER = "user-provenance-test";

function docJson(paragraphs: string[]): string {
  return JSON.stringify({
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: text === "" ? [] : [{ type: "text", text }],
    })),
  });
}

async function setup(): Promise<{ workId: string; unitId: string }> {
  const db = await getDb();
  await db
    .insert(users)
    .values({ id: USER, email: "provenance@example.com" })
    .onConflictDoNothing();
  const work = await createWork(USER, { title: "来歴テスト作品", author: "著者" });
  const unit = await createUnit(USER, work.id, { kind: "episode", title: "第1話" });
  return { workId: work.id, unitId: unit.id };
}

describe("provenance (実 DB)", () => {
  it("保存のたびに来歴が分類される（基準→手入力→貼付→AI→AI改稿）", async () => {
    const { unitId } = await setup();
    const db = await getDb();

    // 1回目: 記録開始前の本文として unknown が基準になる
    await saveDoc(USER, unitId, docJson(["むかしむかし、あるところに。"]), "manual");
    let segments = await loadProvenanceSegments(db, unitId);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.s).toBe("unknown");

    // 2回目: 手で書き足した段落は human、既存は unknown のまま
    await saveDoc(
      USER,
      unitId,
      docJson(["むかしむかし、あるところに。", "少年は山を越えた。"]),
      "manual",
    );
    segments = await loadProvenanceSegments(db, unitId);
    expect(segments.map((s) => s.s)).toEqual(["unknown", "human"]);

    // 3回目: ヒント付きの貼り付けは paste
    const pasted = "外部の資料から持ってきた文章です。";
    await saveDoc(
      USER,
      unitId,
      docJson(["むかしむかし、あるところに。", "少年は山を越えた。", pasted]),
      "auto",
      { paste: [paragraphHash(pasted)] },
    );
    segments = await loadProvenanceSegments(db, unitId);
    expect(segments.map((s) => s.s)).toEqual(["unknown", "human", "paste"]);

    // 4回目: AI チャット経由の保存で増えた段落は ai
    const aiText = "AIが生成した新しい段落です。";
    await saveDoc(
      USER,
      unitId,
      docJson(["むかしむかし、あるところに。", "少年は山を越えた。", pasted, aiText]),
      "ai_adopt",
    );
    segments = await loadProvenanceSegments(db, unitId);
    expect(segments.map((s) => s.s)).toEqual(["unknown", "human", "paste", "ai"]);

    // 5回目: AI 段落の軽い手直しは ai_edited
    await saveDoc(
      USER,
      unitId,
      docJson([
        "むかしむかし、あるところに。",
        "少年は山を越えた。",
        pasted,
        "AIが生成した新しい段落です",
      ]),
      "manual",
    );
    segments = await loadProvenanceSegments(db, unitId);
    expect(segments[3]!.s).toBe("ai_edited");
    expect(segments[3]!.w).toBeGreaterThan(0.8);
  });

  it("作品全体の集計が取れる", async () => {
    const { workId, unitId } = await setup();
    await saveDoc(USER, unitId, docJson(["AIの文章です。"]), "ai_adopt");
    const db = await getDb();
    const provenance = await getWorkProvenance(db, workId);
    expect(provenance.totals.total).toBeGreaterThan(0);
    expect(provenance.totals.aiRate).toBe(1);
    expect(provenance.units).toHaveLength(1);
  });
});

describe("publishing (実 DB)", () => {
  it("公開すると公開ページ用データと証明スナップショットが得られる", async () => {
    const { workId, unitId } = await setup();
    await saveDoc(USER, unitId, docJson(["公開される本文です。"]), "manual");

    const work = await updateWorkPublishing(USER, workId, {
      visibility: "public",
      slug: "test-public-work",
      description: "紹介文です",
      showProvenance: true,
    });
    expect(work.visibility).toBe("public");
    expect(work.publicSlug).toBe("test-public-work");
    expect(work.publishedAt).not.toBeNull();

    const pub = await getPublicWork("test-public-work");
    expect(pub).not.toBeNull();
    expect(pub!.title).toBe("来歴テスト作品");
    expect(pub!.snapshot).not.toBeNull();
    expect(pub!.snapshot!.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(pub!.snapshot!.breakdown.total).toBeGreaterThan(0);
    expect(pub!.totalChars).toBeGreaterThan(0);

    const doc = await getPublicUnitDoc(workId, unitId);
    expect(doc?.plainText).toContain("公開される本文です");

    const listed = await listPublicWorks();
    expect(listed.some((w) => w.id === workId)).toBe(true);

    // 非公開に戻すと公開側からは見えなくなる
    await updateWorkPublishing(USER, workId, { visibility: "private" });
    expect(await getPublicWork("test-public-work")).toBeNull();
    expect(await getPublicUnitDoc(workId, unitId)).toBeNull();
  });

  it("slug の重複と不正な slug はエラーになる", async () => {
    const { workId } = await setup();
    await updateWorkPublishing(USER, workId, { visibility: "public", slug: "dup-slug" });
    const other = await createWork(USER, { title: "別の作品" });
    await expect(
      updateWorkPublishing(USER, other.id, { visibility: "public", slug: "dup-slug" }),
    ).rejects.toThrow("既に使われています");
    await expect(
      updateWorkPublishing(USER, other.id, { visibility: "public", slug: "Bad Slug!" }),
    ).rejects.toThrow("半角英小文字");
  });
});
