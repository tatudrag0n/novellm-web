"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 1つのタブ。path は作品 ID の後ろに付く相対パス（本文タブは空文字） */
export type WorkTabLink = { key: string; label: string; path: string };

/**
 * 作品内タブの見た目と現在地判定だけを担当するクライアント部分。
 * どのタブを出すかはサーバー側（WorkTabs）がサイト設定から決めて props で渡す。
 */
export function WorkTabsNav({ workId, tabs }: { workId: string; tabs: WorkTabLink[] }) {
  const pathname = usePathname();
  const base = `/works/${workId}`;

  return (
    <nav className="flex flex-wrap gap-1 border-b border-neutral-800 pb-2">
      {tabs.map((tab) => {
        const href = `${base}${tab.path}`;
        const active = tab.path === "" ? pathname === base : pathname.startsWith(href);
        return (
          <Link
            key={tab.key}
            href={href}
            prefetch
            className={`px-3 py-1.5 text-xs transition-colors ${
              active
                ? "bg-emerald-950/50 font-semibold text-emerald-300"
                : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
