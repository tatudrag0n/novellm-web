import type { ReactNode } from "react";
import { LEGAL_CONFIG } from "@/lib/legal/config";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";

export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-10">
      <PublicHeader />
      <h1 className="mt-10 text-lg font-bold">{title}</h1>
      <p className="mt-1 text-[10px] text-neutral-500">最終更新: {LEGAL_CONFIG.updatedAt}</p>
      <div className="mt-6 space-y-4 text-xs leading-relaxed text-neutral-300">{children}</div>
      <div className="mt-10">
        <PublicFooter />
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
