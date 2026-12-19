import Link from "next/link";
import { PricingTable } from "@/components/billing/PricingTable";
import { PublicHeader } from "@/components/layout/PublicHeader";

export const metadata = {
  title: "料金",
  description:
    "ベータ期間中は無料プランのみ提供し、AIはBYOK（自分のAPIキー）で使う。無料プランは作品2件まで。有料プランは準備中。",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <PublicHeader />

      <div className="mt-10 text-center">
        <h1 className="text-2xl font-bold">料金プラン</h1>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-400">
          ベータ期間中は無料プランのみで、作品2件、保存履歴10件まで。AIは自分のAPIキー（BYOK）でのみ動き、
          キー不要の運営AIはベータでは提供していない。APIキーの利用料は、Novellmではなく各プロバイダーへ直接払う料金だ。
          有料プランは準備中で購入できず、下の表はその予定だ。ベータ期間中の無料プランで使えるのは、AI校正・設定チェック（矛盾チェック）・AIチャット・会話シミュレーション（いずれもBYOK）と、着せ替え・レイアウト編集。設定集・AI自動振り分け、AI本文生成、画像生成は有料プラン予定の機能で、現在は使えない。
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
