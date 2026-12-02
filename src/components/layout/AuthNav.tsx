"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const linkClass =
  "whitespace-nowrap px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200";
const primaryClass =
  "whitespace-nowrap bg-emerald-600 px-3 py-1.5 font-medium text-white transition-colors hover:bg-emerald-500";

/**
 * ランディングページのナビ。
 * ページ自体は静的なままにしたいので、ログイン状態だけクライアント側で
 * `/api/auth/session` から取得して表示を切り替える。
 */
export function AuthNav() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ user?: unknown } | null>) : null))
      .then((data) => {
        if (!cancelled) setSignedIn(Boolean(data?.user));
      })
      .catch(() => {
        if (!cancelled) setSignedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (signedIn) {
    return (
      <>
        <Link href="/settings/ai" className={linkClass}>
          AI設定
        </Link>
        <Link href="/works" className={primaryClass}>
          作品一覧へ
        </Link>
      </>
    );
  }

  return (
    <Link href="/signin" className={primaryClass}>
      ログイン / 新規登録
    </Link>
  );
}
