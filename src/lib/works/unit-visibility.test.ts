import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createUnit, createWork, saveDoc, setUnitPublishAt, setUnitVisibility } from "./store";
import {
  getPublicUnitDoc,
  getPublicWork,
  isUnitPubliclyVisible,
  listPublicUnits,
  listPublicWorks,
  publiclyVisibleUnitIds,
  updateWorkPublishing,
} from "./publishing";
import { getRatingSummary, getViewerState, rateWork, removeRating } from "@/lib/social/store";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-unit-visibility-${crypto.randomUUID()}.db`;

const AUTHOR = "user-uv-author";
const READER = "user-uv-reader";
const READER2 = "user-uv-reader2";

function docJson(text: string): string {
  return JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
}

async function setup() {
  const db = await getDb();
  await db
    .insert(users)
    .values([
      { id: AUTHOR, email: "uv-author@example.com", name: "作者" },
      { id: READER, email: "uv-reader@example.com", name: "読者" },
      { id: READER2, email: "uv-reader2@example.com", name: "読者2" },
    ])
    .onConflictDoNothing();
  const work = await createWork(AUTHOR, { title: "話公開テスト作品", author: "作者" });
  const chapter = await createUnit(AUTHOR, work.id, { kind: "chapter", title: "第一章" });
  const ep1 = await createUnit(AUTHOR, work.id, {
    kind: "episode",
    title: "第1話",
    parentId: chapter.id,
  });
  const ep2 = await createUnit(AUTHOR, work.id, {
    kind: "episode",
    title: "第2話",
    parentId: chapter.id,
  });
  await saveDoc(AUTHOR, ep1.id, docJson("第一話の本文です。"), "manual");
  await saveDoc(AUTHOR, ep2.id, docJson("第二話の秘密の本文です。"), "manual");
  return { workId: work.id, chapterId: chapter.id, ep1Id: ep1.id, ep2Id: ep2.id, ep1, ep2 };
}

describe("publiclyVisibleUnitIds", () => {
  it("本人・祖先・予約時刻の全部を満たす話だけが公開対象", () => {
    const future = new Date(Date.now() + 60_000);
    const rows = [
      { id: "ch", parentId: null, visibility: "public", publishAt: null },
      { id: "a", parentId: "ch", visibility: "public", publishAt: null },
      { id: "b", parentId: "ch", visibility: "private", publishAt: null },
      { id: "c", parentId: "ch", visibility: "public", publishAt: future },
      { id: "ch2", parentId: null, visibility: "private", publishAt: null },
      { id: "d", parentId: "ch2", visibility: "public", publishAt: null },
    ];
    expect([...publiclyVisibleUnitIds(rows)].sort()).toEqual(["a", "ch"]);
  });
});

describe("一話ずつ公開 (実 DB)", () => {
  it("新しい話は非公開が既定で、初回公開で既存の話は公開になる", async () => {
    const { workId, ep1Id, ep2Id, ep1 } = await setup();
    expect(ep1.visibility).toBe("private");
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });
    const listed = await listPublicUnits(workId);
    expect(listed.map((u) => u.id)).toContain(ep1Id);
    expect(listed.map((u) => u.id)).toContain(ep2Id);
    expect(await getPublicUnitDoc(workId, ep2Id)).not.toBeNull();
  });

  it("話を非公開にすると目次・本文・総文字数・証明から外れる", async () => {
    const { workId, ep1Id, ep2Id } = await setup();
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });
    const before = await getPublicWork(slug);
    expect(before!.snapshot!.breakdown.total).toBeGreaterThan(0);

    await setUnitVisibility(AUTHOR, ep2Id, "private");
    const listed = await listPublicUnits(workId);
    expect(listed.map((u) => u.id)).toContain(ep1Id);
    expect(listed.map((u) => u.id)).not.toContain(ep2Id);
    expect(await getPublicUnitDoc(workId, ep2Id)).toBeNull();
    expect(await isUnitPubliclyVisible(workId, ep2Id)).toBe(false);

    const after = await getPublicWork(slug);
    expect(after!.totalChars).toBeLessThan(before!.totalChars);
    // 証明スナップショットも非公開の話を含まない形に更新される
    expect(after!.snapshot!.contentHash).not.toBe(before!.snapshot!.contentHash);
    expect(after!.snapshot!.breakdown.total).toBeLessThan(before!.snapshot!.breakdown.total);

    // 再び公開すると戻る
    await setUnitVisibility(AUTHOR, ep2Id, "public");
    expect(await getPublicUnitDoc(workId, ep2Id)).not.toBeNull();
  });

  it("作品が非公開の間は話を公開しても公開側に出ない", async () => {
    const { workId, ep1Id } = await setup();
    await setUnitVisibility(AUTHOR, ep1Id, "public");
    expect(await getPublicUnitDoc(workId, ep1Id)).toBeNull();
  });

  it("予約投稿が未来の話は公開設定でも出ない", async () => {
    const { workId, ep2Id } = await setup();
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });
    await setUnitPublishAt(AUTHOR, ep2Id, new Date(Date.now() + 24 * 60 * 60 * 1000));
    const listed = await listPublicUnits(workId);
    expect(listed.map((u) => u.id)).not.toContain(ep2Id);
    expect(await getPublicUnitDoc(workId, ep2Id)).toBeNull();
  });

  it("公開済と下書きが混在する取り込み作品は、初回公開で下書きまで公開されない", async () => {
    const { workId, ep1Id, ep2Id } = await setup();
    // カクヨム取り込み相当: 第1話は公開済、第2話は下書き（非公開）のまま
    await setUnitVisibility(AUTHOR, ep1Id, "public");
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });
    const listed = await listPublicUnits(workId);
    expect(listed.map((u) => u.id)).toContain(ep1Id);
    expect(listed.map((u) => u.id)).not.toContain(ep2Id);
    expect(await getPublicUnitDoc(workId, ep2Id)).toBeNull();
    expect(await isUnitPubliclyVisible(workId, ep2Id)).toBe(false);
  });

  it("他人の話の公開状態は変えられない", async () => {
    const { ep1Id } = await setup();
    await expect(setUnitVisibility(READER, ep1Id, "public")).rejects.toThrow();
  });
});

describe("5段階評価 (実 DB)", () => {
  it("評価・上書き・取り消しと集計ができる", async () => {
    const { workId } = await setup();
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });

    expect(await getRatingSummary(workId)).toEqual({ average: null, count: 0 });
    await rateWork(READER, workId, 5);
    await rateWork(READER2, workId, 3);
    expect(await getRatingSummary(workId)).toEqual({ average: 4, count: 2 });

    // 上書き
    await rateWork(READER, workId, 1);
    expect(await getRatingSummary(workId)).toEqual({ average: 2, count: 2 });
    const state = await getViewerState(READER, workId, AUTHOR);
    expect(state.rating).toBe(1);

    // 取り消し
    await removeRating(READER, workId);
    expect(await getRatingSummary(workId)).toEqual({ average: 3, count: 1 });

    // 一覧にも平均と件数が付き、評価順で並ぶ
    const listed = await listPublicWorks({ sort: "rated" });
    const mine = listed.find((w) => w.id === workId);
    expect(mine!.ratingAverage).toBe(3);
    expect(mine!.ratingCount).toBe(1);
  });

  it("自分の作品・範囲外・非公開作品は評価できない", async () => {
    const { workId } = await setup();
    // 非公開の間は評価できない
    await expect(rateWork(READER, workId, 5)).rejects.toThrow();
    const slug = `uv-${workId.slice(0, 8)}`;
    await updateWorkPublishing(AUTHOR, workId, { visibility: "public", slug });
    await expect(rateWork(AUTHOR, workId, 5)).rejects.toThrow("自分の作品");
    await expect(rateWork(READER, workId, 0)).rejects.toThrow();
    await expect(rateWork(READER, workId, 6)).rejects.toThrow();
    await expect(rateWork(READER, workId, 3.5)).rejects.toThrow();
  });
});
