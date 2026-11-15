"use client";

import Link from "next/link";
import { useCallback } from "react";

/**
 * 「← 戻る」リンク。
 * 直前のページが同一オリジンなら履歴を戻り、そうでなければ fallback へ遷移する。
 * (設定画面から戻ったときにランディングページへ飛ばされるのを防ぐ)
 */
export function BackLink({
  fallback = "/works",
  label = "← 戻る",
  className = "px-2.5 py-1.5 text-sm text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200",
}: {
  fallback?: string;
  label?: string;
  className?: string;
}) {
  const handleClick = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof window === "undefined") return;
    if (window.history.length <= 1) return;
    let sameOrigin = false;
    try {
      sameOrigin =
        document.referrer !== "" && new URL(document.referrer).origin === window.location.origin;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) return;
    event.preventDefault();
    window.history.back();
  }, []);

  return (
    <Link href={fallback} onClick={handleClick} className={className}>
      {label}
    </Link>
  );
}
