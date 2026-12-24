import Link from "next/link";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";

export const metadata = {
  title: "ページが見つかりません",
};

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8">
      <PublicHeader />

      <main className="flex flex-1 flex-col items-center justify-center py-20 text-center">
        <p className="text-[11px] tracking-[0.2em] text-emerald-400">404 NOT FOUND</p>
        <h1 className="mt-3 text-2xl font-bold">ページが見つかりません</h1>
        <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-neutral-400">
          お探しのページは削除されたか、URLが変更された可能性があります。
          Novellmは執筆エディタ専用になったため、公開作品の閲覧ページはありません。
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
          >
            トップに戻る
          </Link>
          <Link
            href="/works"
            className="border border-neutral-700 bg-neutral-900 px-5 py-2.5 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            原稿一覧へ
          </Link>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
