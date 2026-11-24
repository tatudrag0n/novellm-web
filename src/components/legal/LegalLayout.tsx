import type { ReactNode } from "react";
import Link from "next/link";
import { LEGAL_CONFIG } from "@/lib/legal/config";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Link href="/" className="font-bold text-neutral-100">
          Novellm
        </Link>
        <Link href="/pricing" className="text-neutral-400 transition-colors hover:text-neutral-200">
          料金
        </Link>
        <Link href="/explore" className="text-neutral-400 transition-colors hover:text-neutral-200">
          公開作品
        </Link>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
      <h1 className="mt-6 text-lg font-bold">{title}</h1>
      <p className="mt-1 text-[10px] text-neutral-500">最終更新: {LEGAL_CONFIG.updatedAt}</p>
      <div className="mt-6 space-y-4 text-xs leading-relaxed text-neutral-300">{children}</div>
      <div className="mt-10 flex flex-wrap gap-3 border-t border-neutral-800 pt-4 text-[10px] text-neutral-600">
        <Link href="/" className="hover:text-neutral-300">
          トップ
        </Link>
        <Link href="/terms" className="hover:text-neutral-300">
          利用規約
        </Link>
        <Link href="/privacy" className="hover:text-neutral-300">
          プライバシーポリシー
        </Link>
        <Link href="/legal" className="hover:text-neutral-300">
          特定商取引法に基づく表記
        </Link>
        <Link href="/help" className="hover:text-neutral-300">
          ヘルプ
        </Link>
        <Link href="/contact" className="hover:text-neutral-300">
          お問い合わせ
        </Link>
      </div>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mt-6 text-sm font-semibold text-neutral-100">{title}</h2>
      <div className="mt-1 space-y-2">{children}</div>
    </section>
  );
}
