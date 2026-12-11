import Link from "next/link";
import { PricingTable } from "@/components/billing/PricingTable";
import { PublicHeader } from "@/components/layout/PublicHeader";

export const metadata = {
  title: "料金",
  description:
    "無料プランは作品2件まで。有料プランには運営AIの月間トークンが含まれ、BYOKで使う分の利用料は各プロバイダーへの直接払い。",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <PublicHeader />

      <div className="mt-10 text-center">
        <h1 className="text-2xl font-bold">料金プラン</h1>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-400">
          無料プランは作品2件、保存履歴10件まで。有料プランでは上限が広がり、運営AIの月間トークンが付くので、APIキーがなくてもAIは動く。
          自分のキー（BYOK）で使う分は、Novellmではなく各プロバイダーへ直接払う料金だ。
        </p>
      </div>

      <div className="mt-8">
        <PricingTable />
      </div>

      <div className="mt-10 flex flex-wrap justify-center gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-500">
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
