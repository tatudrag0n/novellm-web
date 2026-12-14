import type { ReactNode } from "react";
import { RevealObserver } from "@/components/layout/RevealObserver";

/**
 * ページ遷移ごとに再マウントされる。
 * コンテンツ全体を軽くフェードインさせ、スクロール出現の観測を張り直す。
 */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <div className="motion-page flex min-h-0 flex-1 flex-col">
      <RevealObserver />
      {children}
    </div>
  );
}
