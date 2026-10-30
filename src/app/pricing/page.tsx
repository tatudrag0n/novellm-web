import Link from "next/link";
import { PricingTable } from "@/components/billing/PricingTable";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export const metadata = {
  title: "料金",
  description: "Novellm の料金プラン。AI は BYOK で、料金に AI 利用料は含まれません。",
};

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-center gap-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center bg-gradient-to-br from-emerald-400 to-emerald-600 text-sm font-bold text-white">
            N
          </span>
          <span className="text-sm font-semibold tracking-wide">Novellm</span>
        </Link>
        <Link
          href="/signin"
          className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
        >
          ログイン / 新規登録
        </Link>
        <ThemeToggle />
      </header>

      <div className="mt-10 text-center">
        <h1 className="text-2xl font-bold">料金プラン</h1>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-400">
          日本語小説の執筆に必要な機能を、使う分だけ。AI
          はご自身の API キーで動くため、運営の AI 利用料はかかりません。
        </p>
      </div>

      <div className="mt-8">
        <PricingTable />
      </div>

      <div className="mt-10 flex flex-wrap justify-center gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-600">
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
      </div>
    </div>
  );
}
