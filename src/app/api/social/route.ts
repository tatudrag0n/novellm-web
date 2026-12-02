import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getCurrentUserId } from "@/lib/auth";
import { getPublicWork } from "@/lib/works/publishing";
import {
  countUnitLikes,
  getViewerState,
  getWorkStats,
  hideComment,
  listComments,
  postComment,
  recordView,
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
  ]),
  workId: z.string().min(1).max(64),
  unitId: z.string().min(1).max(64).optional(),
  authorId: z.string().min(1).max(64).optional(),
  commentId: z.string().min(1).max(64).optional(),
  parentId: z.string().min(1).max(64).optional(),
  body: z.string().max(1000).optional(),
  slug: z.string().min(1).max(80).optional(),
});

/** 読者ループ用 API。view と comments 取得は未ログインでも可、それ以外はログイン必須 */
export async function POST(request: Request) {
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  const action = parsed.data;
  try {
    // 公開作品かどうかを常に確認する（非公開作品への操作を防ぐ）
    let workId = action.workId;
    if (action.slug) {
      const work = await getPublicWork(action.slug);
      if (!work) return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
      workId = work.id;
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
      const unitLikes = action.unitId ? await countUnitLikes(action.unitId) : 0;
      const viewer =
        userId && action.authorId
          ? await getViewerState(userId, workId, action.authorId, action.unitId)
          : { liked: false, bookmarked: false, following: false, unitLiked: false };
      return NextResponse.json({ stats, unitLikes, viewer, loggedIn: Boolean(userId) });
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
        if (!action.authorId) throw new Error("authorId が必要です");
        return NextResponse.json({ following: await toggleFollow(userId, action.authorId) });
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
