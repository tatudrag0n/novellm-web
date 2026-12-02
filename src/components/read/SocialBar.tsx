"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface SocialState {
  stats: { views: number; likes: number; bookmarks: number };
  unitLikes: number;
  viewer: { liked: boolean; bookmarked: boolean; following: boolean; unitLiked: boolean };
  loggedIn: boolean;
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

  const act = async (action: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, slug, workId, authorId, unitId }),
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
    return <div className="mt-4 h-9 animate-pulse bg-neutral-900" aria-hidden />;
  }

  const buttonClass = (active: boolean) =>
    `border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 ${
      active
        ? "border-emerald-600 bg-emerald-950/50 text-emerald-200"
        : "border-neutral-700 text-neutral-300 hover:border-emerald-700 hover:text-emerald-200"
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
          ♥ この話にいいね{state.viewer.unitLiked ? "済み" : ""}
        </button>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act("like-work")}
            className={buttonClass(state.viewer.liked)}
          >
            ♥ いいね{state.viewer.liked ? "済み" : ""}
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
    </div>
  );
}
