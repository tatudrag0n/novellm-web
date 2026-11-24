import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicWork, listPublicUnits, type PublicUnitView } from "@/lib/works/publishing";
import { ProvenanceBar, aiRatePercent } from "@/components/works/ProvenanceBar";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<PublicUnitView["kind"], string> = {
  volume: "巻",
  chapter: "章",
  episode: "話",
  scene: "場面",
};

function depthOf(unit: PublicUnitView, byId: Map<string, PublicUnitView>): number {
  let depth = 0;
  let current = unit;
  const seen = new Set<string>();
  while (current.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
    seen.add(current.id);
    depth++;
    current = byId.get(current.parentId)!;
  }
  return Math.min(depth, 3);
}

export default async function PublicWorkPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const work = await getPublicWork(slug);
  if (!work) notFound();
  const units = await listPublicUnits(work.id);
  const byId = new Map(units.map((u) => [u.id, u]));
  const snapshot = work.showProvenance ? work.snapshot : null;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8">
      <header className="flex items-center justify-between text-xs">
        <Link href="/explore" className="text-neutral-400 transition-colors hover:text-emerald-300">
          ← 公開作品一覧
        </Link>
        <Link href="/" className="font-bold text-neutral-200">
          Novellm
        </Link>
      </header>

      <h1 className="mt-8 text-2xl font-bold leading-snug text-neutral-50">{work.title}</h1>
      <p className="mt-1 text-xs text-neutral-500">
        {work.author || "作者未設定"} ・ 全 {work.totalChars.toLocaleString()} 字
        {work.publishedAt && ` ・ ${new Date(work.publishedAt).toLocaleDateString("ja-JP")} 公開`}
      </p>
      {work.description && (
        <p className="mt-4 whitespace-pre-wrap border border-neutral-800 bg-neutral-900 px-4 py-3 text-sm leading-relaxed text-neutral-300">
          {work.description}
        </p>
      )}

      {snapshot && snapshot.breakdown.total > 0 && (
        <section className="mt-4 border border-violet-900/60 bg-violet-950/20 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-violet-200">
              AI生成度 {aiRatePercent(snapshot.breakdown)}%
              <span className="ml-2 font-normal text-violet-300/70">公開時点の制作記録</span>
            </h2>
            <Link
              href={`/verify/${work.slug}`}
              className="text-[11px] text-violet-300 underline decoration-dotted underline-offset-2 hover:text-violet-100"
            >
              証明を確認する
            </Link>
          </div>
          <div className="mt-2">
            <ProvenanceBar totals={snapshot.breakdown} />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-neutral-500">
            この数値は外部テキストへの AI 判定ではなく、Novellm 内で記録された制作過程（AI
            生成・手入力・貼り付け）に基づきます。公開後に執筆が進んだ分は含まれません。
          </p>
        </section>
      )}

      <h2 className="mt-8 text-sm font-semibold text-neutral-200">目次</h2>
      <ul className="mt-2 divide-y divide-neutral-800 border border-neutral-800">
        {units.map((unit) => {
          const depth = depthOf(unit, byId);
          const isContainer = unit.kind === "volume" || unit.kind === "chapter";
          const inner = (
            <span className="flex items-center gap-2" style={{ paddingLeft: `${depth * 16}px` }}>
              <span className="shrink-0 bg-neutral-800 px-1 py-0 text-[9px] text-neutral-500">
                {KIND_LABEL[unit.kind]}
              </span>
              <span className={`min-w-0 flex-1 truncate ${isContainer ? "font-semibold text-neutral-200" : ""}`}>
                {unit.title || "(無題)"}
              </span>
              <span className="shrink-0 text-[10px] text-neutral-600">
                {unit.charCount.toLocaleString()} 字
              </span>
            </span>
          );
          return (
            <li key={unit.id}>
              {isContainer ? (
                <div className="bg-neutral-900/60 px-3 py-2.5 text-xs">{inner}</div>
              ) : (
                <Link
                  href={`/read/${work.slug}/${unit.id}`}
                  className="block px-3 py-2.5 text-xs text-neutral-300 transition-colors hover:bg-neutral-800/70 hover:text-emerald-200"
                >
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
        {units.length === 0 && (
          <li className="px-3 py-6 text-center text-xs text-neutral-500">まだ話がありません</li>
        )}
      </ul>
    </main>
  );
}
