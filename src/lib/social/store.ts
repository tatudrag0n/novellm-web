import { and, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import {
  activityPosts,
  bookmarks,
  comments,
  follows,
  notifications,
  pageViews,
  unitLikes,
  units,
  users,
  workLikes,
  workRatings,
  works,
} from "@/lib/db/schema";

/**
 * 読者ループ（発見→継続→反応）のデータ層。
 * PV は日次集計テーブルに積み、いいね/ブクマ/フォローはログイン必須のトグル。
 * 感想コメントは作品単位・話単位の両方に付けられ、作者は返信できる。
 */

export function todayKey(now = new Date()): string {
  // JST 基準の日付キー（作者も読者も日本の前提）
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}

export async function recordView(workId: string, unitId = "", db?: AppDb): Promise<void> {
  const database = db ?? (await getDb());
  const date = todayKey();
  const id = `${workId}:${unitId}:${date}`;
  await database
    .insert(pageViews)
    .values({ id, workId, unitId, date, count: 1 })
    .onConflictDoUpdate({
      target: [pageViews.workId, pageViews.unitId, pageViews.date],
      set: { count: sql`${pageViews.count} + 1` },
    });
}

export interface WorkStats {
  views: number;
  likes: number;
  bookmarks: number;
}

export async function getWorkStats(workId: string, db?: AppDb): Promise<WorkStats> {
  const database = db ?? (await getDb());
  const [viewRows, likeRows, bookmarkRows] = await Promise.all([
    database
      .select({ total: sql<number>`coalesce(sum(${pageViews.count}), 0)` })
      .from(pageViews)
      .where(eq(pageViews.workId, workId)),
    database.select({ n: count() }).from(workLikes).where(eq(workLikes.workId, workId)),
    database.select({ n: count() }).from(bookmarks).where(eq(bookmarks.workId, workId)),
  ]);
  return {
    views: Number(viewRows[0]?.total ?? 0),
    likes: likeRows[0]?.n ?? 0,
    bookmarks: bookmarkRows[0]?.n ?? 0,
  };
}

/** 複数作品の統計をまとめて取る（一覧表示用） */
export async function getStatsForWorks(
  workIds: string[],
  db?: AppDb,
): Promise<Map<string, WorkStats>> {
  const result = new Map<string, WorkStats>();
  if (workIds.length === 0) return result;
  const database = db ?? (await getDb());
  for (const id of workIds) result.set(id, { views: 0, likes: 0, bookmarks: 0 });
  const [viewRows, likeRows, bookmarkRows] = await Promise.all([
    database
      .select({ workId: pageViews.workId, total: sql<number>`sum(${pageViews.count})` })
      .from(pageViews)
      .where(inArray(pageViews.workId, workIds))
      .groupBy(pageViews.workId),
    database
      .select({ workId: workLikes.workId, n: count() })
      .from(workLikes)
      .where(inArray(workLikes.workId, workIds))
      .groupBy(workLikes.workId),
    database
      .select({ workId: bookmarks.workId, n: count() })
      .from(bookmarks)
      .where(inArray(bookmarks.workId, workIds))
      .groupBy(bookmarks.workId),
  ]);
  for (const row of viewRows) result.get(row.workId)!.views = Number(row.total);
  for (const row of likeRows) result.get(row.workId)!.likes = row.n;
  for (const row of bookmarkRows) result.get(row.workId)!.bookmarks = row.n;
  return result;
}

/** 期間内 PV（ランキング用）。since は YYYY-MM-DD */
export async function getViewsSince(sinceDate: string, db?: AppDb): Promise<Map<string, number>> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ workId: pageViews.workId, total: sql<number>`sum(${pageViews.count})` })
    .from(pageViews)
    .where(gte(pageViews.date, sinceDate))
    .groupBy(pageViews.workId);
  return new Map(rows.map((row) => [row.workId, Number(row.total)]));
}

async function notify(
  database: AppDb,
  input: { userId: string; kind: string; workId?: string; unitId?: string; message: string },
): Promise<void> {
  if (!input.message) return;
  await database.insert(notifications).values({
    id: crypto.randomUUID(),
    userId: input.userId,
    kind: input.kind,
    workId: input.workId ?? null,
    unitId: input.unitId ?? null,
    message: input.message.slice(0, 300),
  });
}

async function displayName(database: AppDb, userId: string): Promise<string> {
  const rows = await database
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0]?.name || rows[0]?.email?.split("@")[0] || "読者";
}

export interface ViewerState {
  liked: boolean;
  bookmarked: boolean;
  following: boolean;
  unitLiked: boolean;
  /** 自分が付けた5段階評価。未評価は null */
  rating: number | null;
}

export async function getViewerState(
  userId: string,
  workId: string,
  authorId: string,
  unitId?: string,
  db?: AppDb,
): Promise<ViewerState> {
  const database = db ?? (await getDb());
  const [like, bookmark, follow, unitLike, rating] = await Promise.all([
    database
      .select({ userId: workLikes.userId })
      .from(workLikes)
      .where(and(eq(workLikes.userId, userId), eq(workLikes.workId, workId)))
      .limit(1),
    database
      .select({ userId: bookmarks.userId })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.workId, workId)))
      .limit(1),
    database
      .select({ followerId: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followerId, userId), eq(follows.authorId, authorId)))
      .limit(1),
    unitId
      ? database
          .select({ userId: unitLikes.userId })
          .from(unitLikes)
          .where(and(eq(unitLikes.userId, userId), eq(unitLikes.unitId, unitId)))
          .limit(1)
      : Promise.resolve([]),
    database
      .select({ score: workRatings.score })
      .from(workRatings)
      .where(and(eq(workRatings.userId, userId), eq(workRatings.workId, workId)))
      .limit(1),
  ]);
  return {
    liked: like.length > 0,
    bookmarked: bookmark.length > 0,
    following: follow.length > 0,
    unitLiked: unitLike.length > 0,
    rating: rating[0]?.score ?? null,
  };
}

async function getWorkOwner(database: AppDb, workId: string): Promise<{ userId: string; title: string } | null> {
  const rows = await database
    .select({ userId: works.userId, title: works.title })
    .from(works)
    .where(eq(works.id, workId))
    .limit(1);
  return rows[0] ?? null;
}

export async function toggleWorkLike(userId: string, workId: string, db?: AppDb): Promise<boolean> {
  const database = db ?? (await getDb());
  const existing = await database
    .select()
    .from(workLikes)
    .where(and(eq(workLikes.userId, userId), eq(workLikes.workId, workId)))
    .limit(1);
  if (existing.length > 0) {
    await database
      .delete(workLikes)
      .where(and(eq(workLikes.userId, userId), eq(workLikes.workId, workId)));
    return false;
  }
  await database.insert(workLikes).values({ userId, workId });
  const owner = await getWorkOwner(database, workId);
  if (owner && owner.userId !== userId) {
    const name = await displayName(database, userId);
    await notify(database, {
      userId: owner.userId,
      kind: "like",
      workId,
      message: `${name} さんが「${owner.title}」にいいねしました`,
    });
  }
  return true;
}

export async function toggleUnitLike(
  userId: string,
  workId: string,
  unitId: string,
  db?: AppDb,
): Promise<boolean> {
  const database = db ?? (await getDb());
  const existing = await database
    .select()
    .from(unitLikes)
    .where(and(eq(unitLikes.userId, userId), eq(unitLikes.unitId, unitId)))
    .limit(1);
  if (existing.length > 0) {
    await database
      .delete(unitLikes)
      .where(and(eq(unitLikes.userId, userId), eq(unitLikes.unitId, unitId)));
    return false;
  }
  await database.insert(unitLikes).values({ userId, unitId, workId });
  return true;
}

export async function countUnitLikes(unitId: string, db?: AppDb): Promise<number> {
  const database = db ?? (await getDb());
  const rows = await database.select({ n: count() }).from(unitLikes).where(eq(unitLikes.unitId, unitId));
  return rows[0]?.n ?? 0;
}

export async function toggleBookmark(userId: string, workId: string, db?: AppDb): Promise<boolean> {
  const database = db ?? (await getDb());
  const existing = await database
    .select()
    .from(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.workId, workId)))
    .limit(1);
  if (existing.length > 0) {
    await database.delete(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.workId, workId)));
    return false;
  }
  await database.insert(bookmarks).values({ userId, workId });
  return true;
}

export interface RatingSummary {
  /** 平均評価（丸め前の値）。評価が無ければ null */
  average: number | null;
  count: number;
}

export async function getRatingSummary(workId: string, db?: AppDb): Promise<RatingSummary> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({
      average: sql<number | null>`avg(${workRatings.score})`,
      n: count(),
    })
    .from(workRatings)
    .where(eq(workRatings.workId, workId));
  const n = rows[0]?.n ?? 0;
  return { average: n > 0 ? Number(rows[0]!.average) : null, count: n };
}

/**
 * 作品に5段階評価を付ける（上書き可能）。
 * 公開中の作品のみ、自分の作品は評価できない。
 */
export async function rateWork(
  userId: string,
  workId: string,
  score: number,
  db?: AppDb,
): Promise<RatingSummary> {
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new Error("評価は1〜5の整数で指定してください");
  }
  const database = db ?? (await getDb());
  const work = (
    await database
      .select({ userId: works.userId, title: works.title, visibility: works.visibility })
      .from(works)
      .where(eq(works.id, workId))
      .limit(1)
  )[0];
  if (!work || work.visibility !== "public") throw new Error("作品が見つかりません");
  if (work.userId === userId) throw new Error("自分の作品は評価できません");
  const existing = await database
    .select({ score: workRatings.score })
    .from(workRatings)
    .where(and(eq(workRatings.userId, userId), eq(workRatings.workId, workId)))
    .limit(1);
  const now = new Date();
  await database
    .insert(workRatings)
    .values({ userId, workId, score, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [workRatings.userId, workRatings.workId],
      set: { score, updatedAt: now },
    });
  if (existing.length === 0) {
    const name = await displayName(database, userId);
    await notify(database, {
      userId: work.userId,
      kind: "rating",
      workId,
      message: `${name} さんが「${work.title}」に星${score}の評価を付けました`,
    });
  }
  return getRatingSummary(workId, database);
}

/** 自分の評価を取り消す */
export async function removeRating(
  userId: string,
  workId: string,
  db?: AppDb,
): Promise<RatingSummary> {
  const database = db ?? (await getDb());
  await database
    .delete(workRatings)
    .where(and(eq(workRatings.userId, userId), eq(workRatings.workId, workId)));
  return getRatingSummary(workId, database);
}

export async function toggleFollow(userId: string, authorId: string, db?: AppDb): Promise<boolean> {
  const database = db ?? (await getDb());
  if (userId === authorId) throw new Error("自分はフォローできません");
  const existing = await database
    .select()
    .from(follows)
    .where(and(eq(follows.followerId, userId), eq(follows.authorId, authorId)))
    .limit(1);
  if (existing.length > 0) {
    await database
      .delete(follows)
      .where(and(eq(follows.followerId, userId), eq(follows.authorId, authorId)));
    return false;
  }
  await database.insert(follows).values({ followerId: userId, authorId });
  const name = await displayName(database, userId);
  await notify(database, {
    userId: authorId,
    kind: "follow",
    message: `${name} さんがあなたをフォローしました`,
  });
  return true;
}

export async function countFollowers(authorId: string, db?: AppDb): Promise<number> {
  const database = db ?? (await getDb());
  const rows = await database.select({ n: count() }).from(follows).where(eq(follows.authorId, authorId));
  return rows[0]?.n ?? 0;
}

/** フォロワーへ更新通知（作者が話を公開・予約時刻に到達したとき等に使う） */
export async function notifyFollowersOfUpdate(
  authorId: string,
  workId: string,
  workTitle: string,
  unitId: string | undefined,
  unitTitle: string,
  db?: AppDb,
): Promise<void> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ followerId: follows.followerId })
    .from(follows)
    .where(eq(follows.authorId, authorId));
  for (const row of rows) {
    await notify(database, {
      userId: row.followerId,
      kind: "update",
      workId,
      unitId,
      message: `「${workTitle}」に新しい話「${unitTitle}」が公開されました`,
    });
  }
}

export interface CommentView {
  id: string;
  userId: string;
  authorName: string;
  body: string;
  parentId: string | null;
  isWorkAuthor: boolean;
  createdAt: string;
}

export async function listComments(
  workId: string,
  unitId: string | null,
  db?: AppDb,
): Promise<CommentView[]> {
  const database = db ?? (await getDb());
  const owner = await getWorkOwner(database, workId);
  const rows = await database
    .select({
      id: comments.id,
      userId: comments.userId,
      body: comments.body,
      parentId: comments.parentId,
      createdAt: comments.createdAt,
      name: users.name,
      email: users.email,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(
      and(
        eq(comments.workId, workId),
        unitId ? eq(comments.unitId, unitId) : isNull(comments.unitId),
        eq(comments.hidden, 0),
      ),
    )
    .orderBy(comments.createdAt)
    .limit(200);
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    authorName: row.name || row.email.split("@")[0] || "読者",
    body: row.body,
    parentId: row.parentId,
    isWorkAuthor: owner?.userId === row.userId,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function postComment(
  userId: string,
  input: { workId: string; unitId?: string; parentId?: string; body: string },
  db?: AppDb,
): Promise<CommentView> {
  const database = db ?? (await getDb());
  const body = input.body.trim();
  if (!body) throw new Error("感想が空です");
  if (body.length > 1000) throw new Error("感想は1000文字までです");
  const id = crypto.randomUUID();
  await database.insert(comments).values({
    id,
    workId: input.workId,
    unitId: input.unitId ?? null,
    userId,
    parentId: input.parentId ?? null,
    body,
  });
  const owner = await getWorkOwner(database, input.workId);
  const name = await displayName(database, userId);
  if (owner && owner.userId !== userId) {
    await notify(database, {
      userId: owner.userId,
      kind: "comment",
      workId: input.workId,
      unitId: input.unitId,
      message: `${name} さんが「${owner.title}」に感想を書きました`,
    });
  }
  // 返信先の投稿者へも通知
  if (input.parentId) {
    const parents = await database
      .select({ userId: comments.userId })
      .from(comments)
      .where(eq(comments.id, input.parentId))
      .limit(1);
    const parentUser = parents[0]?.userId;
    if (parentUser && parentUser !== userId && parentUser !== owner?.userId) {
      await notify(database, {
        userId: parentUser,
        kind: "reply",
        workId: input.workId,
        unitId: input.unitId,
        message: `${name} さんがあなたの感想に返信しました`,
      });
    }
  }
  const created = await listComments(input.workId, input.unitId ?? null, database);
  return created.find((row) => row.id === id)!;
}

/** 作者によるモデレーション: 自分の作品の感想を非表示にする */
export async function hideComment(userId: string, commentId: string, db?: AppDb): Promise<void> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ workId: comments.workId })
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);
  if (!rows[0]) throw new Error("感想が見つかりません");
  const owner = await getWorkOwner(database, rows[0].workId);
  if (!owner || owner.userId !== userId) throw new Error("この感想を操作する権限がありません");
  await database.update(comments).set({ hidden: 1 }).where(eq(comments.id, commentId));
}

export interface NotificationView {
  id: string;
  kind: string;
  workId: string | null;
  unitId: string | null;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export async function listNotifications(userId: string, db?: AppDb): Promise<NotificationView[]> {
  const database = db ?? (await getDb());
  const rows = await database
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(50);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    workId: row.workId,
    unitId: row.unitId,
    message: row.message,
    isRead: row.isRead === 1,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function countUnreadNotifications(userId: string, db?: AppDb): Promise<number> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, 0)));
  return rows[0]?.n ?? 0;
}

export async function markAllNotificationsRead(userId: string, db?: AppDb): Promise<void> {
  const database = db ?? (await getDb());
  await database
    .update(notifications)
    .set({ isRead: 1 })
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, 0)));
}

export interface ActivityPostView {
  id: string;
  userId: string;
  workId: string | null;
  body: string;
  createdAt: string;
}

export async function postActivity(
  userId: string,
  input: { workId?: string; body: string },
  db?: AppDb,
): Promise<ActivityPostView> {
  const database = db ?? (await getDb());
  const body = input.body.trim();
  if (!body) throw new Error("近況が空です");
  if (body.length > 2000) throw new Error("近況は2000文字までです");
  const id = crypto.randomUUID();
  await database.insert(activityPosts).values({ id, userId, workId: input.workId ?? null, body });
  return { id, userId, workId: input.workId ?? null, body, createdAt: new Date().toISOString() };
}

export async function listActivityForWork(workId: string, db?: AppDb): Promise<ActivityPostView[]> {
  const database = db ?? (await getDb());
  const rows = await database
    .select()
    .from(activityPosts)
    .where(eq(activityPosts.workId, workId))
    .orderBy(desc(activityPosts.createdAt))
    .limit(20);
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    workId: row.workId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listBookmarkedWorkIds(userId: string, db?: AppDb): Promise<string[]> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ workId: bookmarks.workId })
    .from(bookmarks)
    .where(eq(bookmarks.userId, userId))
    .orderBy(desc(bookmarks.createdAt));
  return rows.map((row) => row.workId);
}

/** 作者の話別 PV（解析用）。到達率の計算は呼び出し側で行う */
export async function getUnitViewCounts(
  workId: string,
  db?: AppDb,
): Promise<Map<string, number>> {
  const database = db ?? (await getDb());
  const rows = await database
    .select({ unitId: pageViews.unitId, total: sql<number>`sum(${pageViews.count})` })
    .from(pageViews)
    .where(eq(pageViews.workId, workId))
    .groupBy(pageViews.unitId);
  return new Map(rows.map((row) => [row.unitId, Number(row.total)]));
}

export async function getDailyViews(
  workId: string,
  days = 30,
  db?: AppDb,
): Promise<{ date: string; count: number }[]> {
  const database = db ?? (await getDb());
  const since = todayKey(new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000));
  const rows = await database
    .select({ date: pageViews.date, total: sql<number>`sum(${pageViews.count})` })
    .from(pageViews)
    .where(and(eq(pageViews.workId, workId), gte(pageViews.date, since)))
    .groupBy(pageViews.date)
    .orderBy(pageViews.date);
  return rows.map((row) => ({ date: row.date, count: Number(row.total) }));
}

export async function listUnitIdsOfWork(workId: string, db?: AppDb): Promise<string[]> {
  const database = db ?? (await getDb());
  const rows = await database.select({ id: units.id }).from(units).where(eq(units.workId, workId));
  return rows.map((row) => row.id);
}
