import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createUnit, createWork, saveDoc } from "@/lib/works/store";
import { listPublicUnits, updateWorkPublishing } from "@/lib/works/publishing";
import {
  countUnreadNotifications,
  getUnitViewCounts,
  getViewerState,
  getWorkStats,
  hideComment,
  listComments,
  listNotifications,
  postComment,
  recordView,
  toggleBookmark,
  toggleFollow,
  toggleUnitLike,
  toggleWorkLike,
} from "./store";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-social-${crypto.randomUUID()}.db`;

const AUTHOR = "user-social-author";
const READER = "user-social-reader";

async function setup(): Promise<{ workId: string; unitId: string; unit2Id: string }> {
  const db = await getDb();
  await db
    .insert(users)
    .values([
      { id: AUTHOR, email: "author@example.com", name: "作者さん" },
      { id: READER, email: "reader@example.com", name: "読者さん" },
    ])
    .onConflictDoNothing();
  const work = await createWork(AUTHOR, { title: "ソーシャルテスト作品", author: "作者さん" });
  const unit = await createUnit(AUTHOR, work.id, { kind: "episode", title: "第1話" });
  const unit2 = await createUnit(AUTHOR, work.id, { kind: "episode", title: "第2話" });
  const docJson = JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "本文です。" }] }],
  });
  await saveDoc(AUTHOR, unit.id, docJson, "manual");
  await saveDoc(AUTHOR, unit2.id, docJson, "manual");
  await updateWorkPublishing(AUTHOR, work.id, {
    visibility: "public",
    slug: `social-${work.id.slice(0, 8)}`,
    genre: "SF",
    tags: ["宇宙", "冒険"],
    status: "serializing",
  });
  return { workId: work.id, unitId: unit.id, unit2Id: unit2.id };
}

describe("social store (実 DB)", () => {
  it("PV が日次集計され、話別にも数えられる", async () => {
    const { workId, unitId } = await setup();
    await recordView(workId);
    await recordView(workId, unitId);
    await recordView(workId, unitId);
    const stats = await getWorkStats(workId);
    expect(stats.views).toBe(3);
    const unitCounts = await getUnitViewCounts(workId);
    expect(unitCounts.get(unitId)).toBe(2);
    expect(unitCounts.get("")).toBe(1);
  });

  it("いいね・ブクマ・フォローはトグルで、作者へ通知が届く", async () => {
    const { workId, unitId } = await setup();
    expect(await toggleWorkLike(READER, workId)).toBe(true);
    expect(await toggleWorkLike(READER, workId)).toBe(false);
    expect(await toggleWorkLike(READER, workId)).toBe(true);
    expect(await toggleBookmark(READER, workId)).toBe(true);
    expect(await toggleUnitLike(READER, workId, unitId)).toBe(true);
    expect(await toggleFollow(READER, AUTHOR)).toBe(true);

    const state = await getViewerState(READER, workId, AUTHOR, unitId);
    expect(state).toEqual({
      liked: true,
      bookmarked: true,
      following: true,
      unitLiked: true,
      rating: null,
    });

    const stats = await getWorkStats(workId);
    expect(stats.likes).toBe(1);
    expect(stats.bookmarks).toBe(1);

    const notifications = await listNotifications(AUTHOR);
    expect(notifications.some((n) => n.kind === "like")).toBe(true);
    expect(notifications.some((n) => n.kind === "follow")).toBe(true);
    expect(await countUnreadNotifications(AUTHOR)).toBe(notifications.length);
  });

  it("感想は作品・話に付けられ、返信と作者の非表示ができる", async () => {
    const { workId, unitId } = await setup();
    const comment = await postComment(READER, { workId, unitId, body: "面白かったです" });
    expect(comment.authorName).toBe("読者さん");
    const reply = await postComment(AUTHOR, {
      workId,
      unitId,
      parentId: comment.id,
      body: "ありがとうございます",
    });
    expect(reply.isWorkAuthor).toBe(true);

    const unitComments = await listComments(workId, unitId);
    expect(unitComments).toHaveLength(2);
    const workComments = await listComments(workId, null);
    expect(workComments).toHaveLength(0);

    // 読者は他人の感想を消せない、作者は消せる
    await expect(hideComment(READER, comment.id)).rejects.toThrow();
    await hideComment(AUTHOR, comment.id);
    const after = await listComments(workId, unitId);
    expect(after.map((row) => row.id)).not.toContain(comment.id);
  });

  it("予約投稿の未来の話は公開一覧に出ない", async () => {
    const { workId, unit2Id } = await setup();
    const db = await getDb();
    const { units } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    await db
      .update(units)
      .set({ publishAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
      .where(eq(units.id, unit2Id));
    const listed = await listPublicUnits(workId);
    expect(listed.map((unit) => unit.id)).not.toContain(unit2Id);
  });
});
