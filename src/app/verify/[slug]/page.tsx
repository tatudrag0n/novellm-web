import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicWork } from "@/lib/works/publishing";
import { ProvenanceBar, aiRatePercent } from "@/components/works/ProvenanceBar";

export const dynamic = "force-dynamic";

/**
 * 公開証明の検証ページ。公開時点に固定された本文ハッシュと来歴の内訳を示す。
 * 本文が公開後に書き換えられていても、証明は公開時点の記録のまま残る。
 */
export default async function VerifyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const work = await getPublicWork(slug);
  if (!work || !work.snapshot) notFound();
  const snapshot = work.snapshot;
  const b = snapshot.breakdown;
  const rows: { label: string; chars: number; note: string }[] = [
    { label: "人力（手入力）", chars: b.human, note: "エディタで直接入力された文章" },
    { label: "AI生成", chars: b.ai, note: "Novellm の AI が生成し、そのまま残っている文章" },
    { label: "AI改稿", chars: b.aiEdited, note: "AI 生成後に手直しされた文章（AI 度では類似度で按分）" },
    { label: "外部貼付", chars: b.paste, note: "外部から貼り付け・取り込みされた文章" },
    { label: "記録なし", chars: b.unknown, note: "来歴の記録開始前・復元などで判定できない文章" },
  ];

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8">
      <header className="flex items-center justify-between text-xs">
        <Link
          href={`/read/${work.slug}`}
          className="text-neutral-400 transition-colors hover:text-emerald-300"
        >
          ← 作品ページ
        </Link>
        <Link href="/" className="font-bold text-neutral-200">
          Novellm
        </Link>
      </header>

      <h1 className="mt-8 text-xl font-bold text-neutral-50">公開証明</h1>
      <p className="mt-1 text-xs text-neutral-500">
        「{work.title}」の公開時点の制作記録です。
      </p>

      <section className="mt-5 border border-neutral-800 bg-neutral-900 px-4 py-4">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-neutral-400">AI生成度（公開時点）</span>
          <span className="text-2xl font-bold text-neutral-50">{aiRatePercent(b)}%</span>
        </div>
        <div className="mt-2">
          <ProvenanceBar totals={b} />
        </div>
        <table className="mt-4 w-full text-xs">
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-neutral-800">
                <td className="py-2 pr-2 font-medium text-neutral-200">{row.label}</td>
                <td className="py-2 pr-2 text-right tabular-nums text-neutral-300">
                  {row.chars.toLocaleString()} 字
                  <span className="ml-1 text-neutral-500">
                    ({b.total > 0 ? Math.round((row.chars / b.total) * 1000) / 10 : 0}%)
                  </span>
                </td>
                <td className="hidden py-2 text-neutral-500 sm:table-cell">{row.note}</td>
              </tr>
            ))}
            <tr className="border-t border-neutral-700">
              <td className="py-2 font-medium text-neutral-200">合計</td>
              <td className="py-2 text-right tabular-nums text-neutral-100">
                {b.total.toLocaleString()} 字
              </td>
              <td className="hidden sm:table-cell" />
            </tr>
          </tbody>
        </table>
      </section>

      <section className="mt-4 border border-neutral-800 px-4 py-4 text-xs leading-relaxed text-neutral-400">
        <h2 className="font-semibold text-neutral-200">証明の内容</h2>
        <dl className="mt-2 space-y-1.5">
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-neutral-500">本文ハッシュ</dt>
            <dd className="min-w-0 break-all font-mono text-[11px] text-neutral-300">
              SHA-256: {snapshot.contentHash}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-neutral-500">公開日時</dt>
            <dd>{new Date(snapshot.publishedAt).toLocaleString("ja-JP")}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-neutral-500">算出ルール</dt>
            <dd>来歴ポリシー {snapshot.policyVersion}</dd>
          </div>
        </dl>
        <h2 className="mt-4 font-semibold text-neutral-200">仕組みと限界</h2>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>
            Novellm 内では、AI の生成・手入力・貼り付けの経路がすべて記録されるため、その範囲では来歴を正確に追えます。これは外部の文章に対する「AI
            検出」ではありません。
          </li>
          <li>
            外部で書かれた文章を貼り付けた場合は「外部貼付」として区別されます。ただし、AI
            の文章を手で打ち直した場合など、原理的に判別できないケースは人力として数えられます。
          </li>
          <li>
            この証明は公開時点の本文と内訳を固定したものです。公開後に作者が執筆を進めても証明は更新されません（再公開で更新されます）。
          </li>
        </ul>
      </section>
    </main>
  );
}
