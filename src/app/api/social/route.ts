import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getCurrentUserId } from "@/lib/auth";
import {
  getPublicWork,
  getPublicWorkById,
  isUnitPubliclyVisible,
} from "@/lib/works/publishing";
import {
  countUnitLikes,
  getRatingSummary,
  getViewerState,
  getWorkStats,
  hideComment,
  listComments,
  postComment,
  rateWork,
  recordView,
  removeRating,
  toggleBookmark,
  toggleFollow,
  toggleUnitLike,
  toggleWorkLike,
} from "@/lib/social/store";

const Schema = z.object({
  action: z.enum([
    "view",
    "state",
    "like-work",
    "like-unit",
    "bookmark",
    "follow",
    "comment",
    "comment-hide",
    "comments",
    "rate",
  ]),
  workId: z.string().min(1).max(64),
  unitId: z.string().min(1).max(64).optional(),
  authorId: z.string().min(1).max(64).optional(),
  commentId: z.string().min(1).max(64).optional(),
  parentId: z.string().min(1).max(64).optional(),
  body: z.string().max(1000).optional(),
  slug: z.string().min(1).max(80).optional(),
  /** 5段階評価。null で取り消し */
  score: z.number().int().min(1).max(5).nullable().optional(),
});

/** 読者ループ用 API。view と comments 取得は未ログインでも可、それ以外はログイン必須 */
export async function POST(request: Request) {
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  const action = parsed.data;
  try {
    // 公開作品かどうかを常に確認する（非公開作品への操作を防ぐ）。
    // 感想の非表示だけは、公開を止めた後でも作者が操作できるよう例外にする
    let workId = action.workId;
    let authorId = action.authorId;
    if (action.action !== "comment-hide") {
      const work = action.slug
        ? await getPublicWork(action.slug)
        : await getPublicWorkById(action.workId);
      if (!work) return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
      workId = work.id;
      authorId = work.authorId;
      // 話単位の操作は、その話自体が公開中（非公開・予約中は不可）のときだけ
      if (
        action.unitId &&
        (action.action === "like-unit" || action.action === "comment" || action.action === "view")
      ) {
        if (!(await isUnitPubliclyVisible(workId, action.unitId))) {
          return NextResponse.json({ error: "話が見つかりません" }, { status: 404 });
        }
      }
    }

    if (action.action === "view") {
      await recordView(workId, action.unitId ?? "");
      return NextResponse.json({ ok: true });
    }
    if (action.action === "comments") {
      const comments = await listComments(workId, action.unitId ?? null);
      return NextResponse.json({ comments });
    }
    if (action.action === "state") {
      const userId = await getCurrentUserId();
      const stats = await getWorkStats(workId);
      const rating = await getRatingSummary(workId);
      const unitLikes = action.unitId ? await countUnitLikes(action.unitId) : 0;
      const viewer =
        userId && authorId
          ? await getViewerState(userId, workId, authorId, action.unitId)
          : { liked: false, bookmarked: false, following: false, unitLiked: false, rating: null };
      return NextResponse.json({
        stats,
        rating,
        unitLikes,
        viewer,
        loggedIn: Boolean(userId),
        isAuthor: Boolean(userId && authorId && userId === authorId),
      });
    }

    const auth = await getUserIdOr401();
    if ("response" in auth) return auth.response;
    const userId = auth.userId;

    switch (action.action) {
      case "like-work":
        return NextResponse.json({ liked: await toggleWorkLike(userId, workId) });
      case "like-unit":
        if (!action.unitId) throw new Error("unitId が必要です");
        return NextResponse.json({ liked: await toggleUnitLike(userId, workId, action.unitId) });
      case "bookmark":
        return NextResponse.json({ bookmarked: await toggleBookmark(userId, workId) });
      case "follow":
        if (!authorId) throw new Error("authorId が必要です");
        return NextResponse.json({ following: await toggleFollow(userId, authorId) });
      case "rate": {
        if (action.score === undefined) throw new Error("score が必要です");
        const rating =
          action.score === null
            ? await removeRating(userId, workId)
            : await rateWork(userId, workId, action.score);
        return NextResponse.json({ rating, myRating: action.score });
      }
      case "comment": {
        if (!action.body) throw new Error("感想が空です");
        const comment = await postComment(userId, {
          workId,
          unitId: action.unitId,
          parentId: action.parentId,
          body: action.body,
        });
        return NextResponse.json({ comment });
      }
      case "comment-hide":
        if (!action.commentId) throw new Error("commentId が必要です");
        await hideComment(userId, action.commentId);
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "不明な操作です" }, { status: 400 });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
