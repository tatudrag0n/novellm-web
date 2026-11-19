"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 1つのタブ。path は作品 ID の後ろに付く相対パス（本文タブは空文字） */
export type WorkTabLink = { key: string; label: string; path: string };

const PRIMARY_TABS = new Set(["body", "chat"]);

/**
 * 作品内の入口を「本文」「AIチャット」と、まとめた「設定・素材」に分ける。
 * 設定系を横一列に並べず、今いる場所もサマリーに出すことで迷子を減らす。
 */
export function WorkTabsNav({ workId, tabs }: { workId: string; tabs: WorkTabLink[] }) {
  const pathname = usePathname();
  const base = `/works/${workId}`;
  const primary = tabs.filter((tab) => PRIMARY_TABS.has(tab.key));
  const management = tabs.filter((tab) => !PRIMARY_TABS.has(tab.key));
  const isActive = (tab: WorkTabLink): boolean =>
    tab.path === "" ? pathname === base : pathname.startsWith(`${base}${tab.path}`);
  const activeManagement = management.find(isActive);

  const linkClass = (active: boolean): string =>
    `px-3 py-2 text-xs transition-colors ${
      active
        ? "border-b-2 border-emerald-500 bg-emerald-950/30 font-semibold text-emerald-300"
        : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
    }`;

  return (
    <nav aria-label="作品の操作" className="flex flex-wrap items-center gap-1 border-b border-neutral-800">
      {primary.map((tab) => (
        <Link key={tab.key} href={`${base}${tab.path}`} prefetch className={linkClass(isActive(tab))}>
          {tab.label}
        </Link>
      ))}
      {management.length > 0 && (
        <details className="relative">
          <summary
            className={`cursor-pointer list-none px-3 py-2 text-xs transition-colors marker:hidden ${
              activeManagement
                ? "border-b-2 border-emerald-500 bg-emerald-950/30 font-semibold text-emerald-300"
                : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            }`}
          >
            {activeManagement ? `設定・素材 · ${activeManagement.label}` : "設定・素材"}
            <span aria-hidden="true" className="ml-1 text-[9px]">▾</span>
          </summary>
          <div className="absolute left-0 top-full z-20 mt-1 min-w-44 border border-neutral-700 bg-neutral-950 p-1 shadow-xl">
            {management.map((tab) => (
              <Link
                key={tab.key}
                href={`${base}${tab.path}`}
                prefetch
                className={`block px-3 py-2 text-xs transition-colors ${
                  isActive(tab)
                    ? "bg-emerald-950/50 font-semibold text-emerald-300"
                    : "text-neutral-300 hover:bg-neutral-800"
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </details>
      )}
    </nav>
  );
}
