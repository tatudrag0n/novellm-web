"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface SocialState {
  stats: { views: number; likes: number; bookmarks: number };
  rating: { average: number | null; count: number };
  unitLikes: number;
  viewer: {
    liked: boolean;
    bookmarked: boolean;
    following: boolean;
    unitLiked: boolean;
    rating: number | null;
  };
  loggedIn: boolean;
  isAuthor: boolean;
}

/**
 * 公開作品ページの反応バー（いいね / ブックマーク / 作者フォロー / 話いいね）。
 * 状態は /api/social の state アクションで取得し、トグルも同じ API で行う。
 */
export function SocialBar({
  slug,
  workId,
  authorId,
  unitId,
}: {
  slug: string;
  workId: string;
  authorId: string;
  unitId?: string;
}) {
  const [state, setState] = useState<SocialState | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state", slug, workId, authorId, unitId }),
    });
    if (res.ok) setState((await res.json()) as SocialState);
  }, [slug, workId, authorId, unitId]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state", slug, workId, authorId, unitId }),
    })
      .then(async (res) => {
        if (!cancelled && res.ok) setState((await res.json()) as SocialState);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug, workId, authorId, unitId]);

  const act = async (action: string, extra?: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, slug, workId, authorId, unitId, ...extra }),
      });
      if (res.status === 401) {
        window.location.href = "/signin";
        return;
      }
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return <div className="motion-skeleton mt-4 h-9 bg-neutral-900" aria-hidden />;
  }

  const buttonClass = (active: boolean) =>
    `border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 ${
      active
        ? "border-emerald-600 bg-emerald-950/50 text-emerald-300"
        : "border-neutral-700 text-neutral-300 hover:border-emerald-700 hover:text-emerald-300"
    }`;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-neutral-500">
        {state.stats.views.toLocaleString()} PV ・ いいね {state.stats.likes} ・ ブクマ{" "}
        {state.stats.bookmarks}
        {unitId ? ` ・ この話のいいね ${state.unitLikes}` : ""}
      </span>
      <span className="mx-1 hidden h-4 w-px bg-neutral-800 sm:block" />
      {unitId ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act("like-unit")}
          className={buttonClass(state.viewer.unitLiked)}
        >
          <span key={String(state.viewer.unitLiked)} className={state.viewer.unitLiked ? "motion-pop-icon" : undefined}>♥</span> この話にいいね{state.viewer.unitLiked ? "済み" : ""}
        </button>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act("like-work")}
            className={buttonClass(state.viewer.liked)}
          >
            <span key={String(state.viewer.liked)} className={state.viewer.liked ? "motion-pop-icon" : undefined}>♥</span> いいね{state.viewer.liked ? "済み" : ""}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act("bookmark")}
            className={buttonClass(state.viewer.bookmarked)}
          >
            🔖 ブックマーク{state.viewer.bookmarked ? "済み" : ""}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act("follow")}
            className={buttonClass(state.viewer.following)}
          >
            作者をフォロー{state.viewer.following ? "中" : ""}
          </button>
        </>
      )}
      {!state.loggedIn && (
        <Link href="/signin" className="text-[11px] text-neutral-500 underline underline-offset-2 hover:text-neutral-300">
          ログインすると反応できます
        </Link>
      )}
      {!unitId && (
        <div className="flex w-full flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] text-neutral-500">
            評価{" "}
            {state.rating.average === null
              ? "まだ評価がありません"
              : `★ ${state.rating.average.toFixed(1)}（${state.rating.count}件）`}
          </span>
          {state.isAuthor ? (
            <span className="text-[11px] text-neutral-500">自分の作品は評価できません</span>
          ) : (
            <>
              <span className="flex items-center gap-0.5" role="radiogroup" aria-label="この作品を評価する">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    role="radio"
                    aria-checked={state.viewer.rating === score}
                    aria-label={`星${score}`}
                    disabled={busy}
                    onClick={() => void act("rate", { score })}
                    className={`motion-star px-0.5 text-base leading-none transition-colors disabled:opacity-50 ${
                      state.viewer.rating !== null && score <= state.viewer.rating
                        ? "text-amber-400"
                        : "text-neutral-600 hover:text-amber-300"
                    }`}
                  >
                    <span
                      key={String(state.viewer.rating)}
                      className={
                        state.viewer.rating !== null && score <= state.viewer.rating
                          ? "motion-pop-icon"
                          : undefined
                      }
                      style={{ animationDelay: `${score * 40}ms` }}
                    >
                      ★
                    </span>
                  </button>
                ))}
              </span>
              {state.viewer.rating !== null && (
                <>
                  <span className="text-[11px] text-neutral-500">
                    あなたの評価: 星{state.viewer.rating}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act("rate", { score: null })}
                    className="text-[11px] text-neutral-500 underline underline-offset-2 hover:text-neutral-300 disabled:opacity-50"
                  >
                    取り消す
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
