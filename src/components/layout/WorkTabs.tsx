"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { key: "body", label: "本文", path: "" },
  { key: "characters", label: "人物設定", path: "/characters" },
  { key: "world", label: "世界観", path: "/world" },
  { key: "expressions", label: "表現集", path: "/expressions" },
  { key: "settings", label: "設定集", path: "/settings" },
  { key: "ruby", label: "ルビ・圏点", path: "/ruby" },
  { key: "cover", label: "表紙", path: "/cover" },
];

/** 作品内のタブ。先読みされるので移動が速い */
export function WorkTabs({ workId }: { workId: string }) {
  const pathname = usePathname();
  const base = `/works/${workId}`;

  return (
    <nav className="flex flex-wrap gap-1 border-b border-neutral-800 pb-2">
      {TABS.map((tab) => {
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
