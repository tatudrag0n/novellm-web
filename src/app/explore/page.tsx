import Link from "next/link";
import { listPublicWorks } from "@/lib/works/publishing";
import { ProvenanceBar, aiRatePercent } from "@/components/works/ProvenanceBar";

export const dynamic = "force-dynamic";

export default async function ExplorePage() {
  const works = await listPublicWorks();
  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-4 py-8">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm font-bold tracking-wide text-neutral-100">
          Novellm
        </Link>
        <Link
          href="/works"
          className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
        >
          執筆をはじめる
        </Link>
      </header>

      <h1 className="mt-8 text-xl font-bold text-neutral-50">公開作品</h1>
      <p className="mt-1 text-xs leading-relaxed text-neutral-400">
        Novellm で執筆され、作者が公開した作品です。AI生成度は、外部の文章への推定判定ではなく、
        Novellm 内の制作記録に基づく来歴表示です。
      </p>

      {works.length === 0 ? (
        <div className="mt-10 border border-dashed border-neutral-700 px-6 py-10 text-center">
          <p className="text-xs text-neutral-400">まだ公開作品がありません。</p>
          <p className="mx-auto mt-2 max-w-md text-[11px] leading-relaxed text-neutral-500">
            Novellm で執筆した作品は、作者が公開設定にするとここに並びます。
            公開した作品には、制作記録に基づく AI生成度の内訳と証明が付きます。
          </p>
          <Link
            href="/signin"
            className="mt-4 inline-block bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            最初の作品を公開する
          </Link>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {works.map((work) => (
            <li key={work.id}>
              <Link
                href={`/read/${work.slug}`}
                className="block h-full border border-neutral-800 bg-neutral-900 px-5 py-4 transition-colors hover:border-emerald-700 hover:bg-neutral-800/70"
              >
                <div className="truncate text-sm font-semibold text-neutral-50">{work.title}</div>
                <div className="mt-0.5 text-[11px] text-neutral-500">
                  {work.author || "作者未設定"} ・ {work.totalChars.toLocaleString()} 字
                  {work.publishedAt &&
                    ` ・ ${new Date(work.publishedAt).toLocaleDateString("ja-JP")} 公開`}
                </div>
                {work.description && (
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-neutral-400">
                    {work.description}
                  </p>
                )}
                {work.showProvenance && work.snapshot && work.snapshot.breakdown.total > 0 && (
                  <div className="mt-3">
                    <div className="flex items-baseline justify-between text-[11px] text-neutral-400">
                      <span>AI生成度（公開時点の記録）</span>
                      <span className="font-semibold text-neutral-100">
                        {aiRatePercent(work.snapshot.breakdown)}%
                      </span>
                    </div>
                    <div className="mt-1">
                      <ProvenanceBar totals={work.snapshot.breakdown} showLegend={false} />
                    </div>
                  </div>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <footer className="mt-12 flex flex-wrap gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-600">
        <Link href="/" className="hover:text-neutral-300">
          トップ
        </Link>
        <Link href="/pricing" className="hover:text-neutral-300">
          料金
        </Link>
        <Link href="/help" className="hover:text-neutral-300">
          ヘルプ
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
        <Link href="/contact" className="hover:text-neutral-300">
          お問い合わせ
        </Link>
      </footer>
    </main>
  );
}
