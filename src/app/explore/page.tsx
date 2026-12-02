import Link from "next/link";
import { listPublicWorks } from "@/lib/works/publishing";
import { WORK_GENRES } from "@/lib/works/tags";
import { ProvenanceBar, aiRatePercent } from "@/components/works/ProvenanceBar";
import { getStatsForWorks } from "@/lib/social/store";

export const dynamic = "force-dynamic";

const SORTS = [
  { key: "new", label: "新着" },
  { key: "updated", label: "更新順" },
  { key: "popular", label: "人気（30日PV）" },
  { key: "liked", label: "いいね順" },
] as const;

type SortKey = (typeof SORTS)[number]["key"];

function isNewWork(publishedAt: string | null): boolean {
  if (!publishedAt) return false;
  return Date.now() - new Date(publishedAt).getTime() < 60 * 24 * 60 * 60 * 1000;
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; genre?: string; tag?: string; status?: string; ai?: string; sort?: string }>;
}) {
  const params = await searchParams;
  const sort = (SORTS.some((item) => item.key === params.sort) ? params.sort : "new") as SortKey;
  const works = await listPublicWorks({
    query: params.q,
    genre: params.genre,
    tag: params.tag,
    status: params.status,
    aiFilter: params.ai === "low" ? "low" : undefined,
    sort,
    limit: 60,
  });
  const stats = await getStatsForWorks(works.map((work) => work.id));

  const buildHref = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = {
      q: params.q,
      genre: params.genre,
      tag: params.tag,
      status: params.status,
      ai: params.ai,
      sort: sort === "new" ? undefined : sort,
      ...patch,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/explore?${qs}` : "/explore";
  };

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

      <form method="get" action="/explore" className="mt-5 flex flex-wrap gap-2">
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="タイトル・作者・あらすじ・タグで検索"
          className="min-w-0 flex-1 border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-emerald-600 focus:outline-none"
        />
        <select
          name="genre"
          defaultValue={params.genre ?? ""}
          className="border border-neutral-700 bg-neutral-900 px-2 py-2 text-xs text-neutral-200 focus:border-emerald-600 focus:outline-none"
        >
          <option value="">全ジャンル</option>
          {WORK_GENRES.map((genre) => (
            <option key={genre} value={genre}>
              {genre}
            </option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={params.status ?? ""}
          className="border border-neutral-700 bg-neutral-900 px-2 py-2 text-xs text-neutral-200 focus:border-emerald-600 focus:outline-none"
        >
          <option value="">連載・完結すべて</option>
          <option value="serializing">連載中</option>
          <option value="completed">完結</option>
        </select>
        <select
          name="ai"
          defaultValue={params.ai ?? ""}
          className="border border-neutral-700 bg-neutral-900 px-2 py-2 text-xs text-neutral-200 focus:border-emerald-600 focus:outline-none"
        >
          <option value="">AI度すべて</option>
          <option value="low">人力中心（AI度50%未満）</option>
        </select>
        {sort !== "new" && <input type="hidden" name="sort" value={sort} />}
        <button
          type="submit"
          className="bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
        >
          検索
        </button>
      </form>

      <nav className="mt-4 flex flex-wrap gap-1 text-xs">
        {SORTS.map((item) => (
          <Link
            key={item.key}
            href={buildHref({ sort: item.key === "new" ? undefined : item.key })}
            className={`px-3 py-1.5 transition-colors ${
              sort === item.key
                ? "bg-emerald-950 text-emerald-200"
                : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            }`}
          >
            {item.label}
          </Link>
        ))}
        {params.tag && (
          <span className="ml-2 bg-neutral-800 px-2 py-1.5 text-neutral-200">
            タグ: #{params.tag}{" "}
            <Link href={buildHref({ tag: undefined })} className="text-neutral-400 hover:text-neutral-100">
              ×
            </Link>
          </span>
        )}
      </nav>

      {works.length === 0 ? (
        <div className="mt-8 border border-dashed border-neutral-700 px-6 py-10 text-center">
          <p className="text-xs text-neutral-400">
            {params.q || params.genre || params.tag ? "条件に合う公開作品がありません。" : "まだ公開作品がありません。"}
          </p>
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
          {works.map((work) => {
            const workStats = stats.get(work.id);
            return (
              <li key={work.id}>
                <Link
                  href={`/read/${work.slug}`}
                  className="block h-full border border-neutral-800 bg-neutral-900 px-5 py-4 transition-colors hover:border-emerald-700 hover:bg-neutral-800/70"
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-50">
                      {work.title}
                    </div>
                    {isNewWork(work.publishedAt) && (
                      <span className="shrink-0 bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        新人・新作
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">
                    {work.author || "作者未設定"} ・ {work.totalChars.toLocaleString()} 字
                    {work.publishedAt &&
                      ` ・ ${new Date(work.publishedAt).toLocaleDateString("ja-JP")} 公開`}
                  </div>
                  {(work.genre || work.tags.length > 0) && (
                    <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] text-neutral-400">
                      {work.genre && <span className="bg-emerald-950 px-1.5 py-0.5 text-emerald-200">{work.genre}</span>}
                      <span className="bg-neutral-800 px-1.5 py-0.5">
                        {work.status === "completed" ? "完結" : "連載中"}
                      </span>
                      {work.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="bg-neutral-800 px-1.5 py-0.5">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {work.description && (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-neutral-400">
                      {work.description}
                    </p>
                  )}
                  {workStats && (workStats.views > 0 || workStats.likes > 0) && (
                    <p className="mt-2 text-[10px] text-neutral-500">
                      {workStats.views.toLocaleString()} PV ・ ♥ {workStats.likes} ・ ブクマ{" "}
                      {workStats.bookmarks}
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
            );
          })}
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
