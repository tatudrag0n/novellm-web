import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { AuthorHub } from "@/components/works/AuthorHub";
import { getCurrentUserId } from "@/lib/auth";
import { getWork, listUnits } from "@/lib/works/store";
import {
  countFollowers,
  getDailyViews,
  getRatingSummary,
  getUnitViewCounts,
  getWorkStats,
  listActivityForWork,
} from "@/lib/social/store";

export const dynamic = "force-dynamic";

/**
 * 作者ダッシュボード: PV 解析（話別・到達率・日別）、予約投稿の管理、近況ノート投稿。
 * 競合（なろう解析 / カクヨム予約投稿）から取り込んだ作者側ループ。
 */
export default async function WorkAnalyticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const work = await getWork(userId, id);
  if (!work) notFound();

  const [units, stats, unitViews, daily, followers, activity, rating] = await Promise.all([
    listUnits(userId, id),
    getWorkStats(id),
    getUnitViewCounts(id),
    getDailyViews(id, 30),
    countFollowers(userId),
    listActivityForWork(id),
    getRatingSummary(id),
  ]);

  const leaves = units.filter((unit) => unit.kind === "episode" || unit.kind === "scene");
  const firstLeafViews = leaves.length > 0 ? (unitViews.get(leaves[0]!.id) ?? 0) : 0;
  const maxDaily = Math.max(1, ...daily.map((row) => row.count));

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <p className="text-xs">
          <Link href="/works" className="text-neutral-400 hover:text-emerald-300">
            ← 作品一覧
          </Link>
          <span className="mx-2 text-neutral-500">/</span>
          <Link href={`/works/${work.id}`} className="text-neutral-400 hover:text-emerald-300">
            エディタ
          </Link>
        </p>
        <h1 className="mt-3 text-lg font-bold text-neutral-50">
          {work.title}
          <span className="ml-2 text-xs font-normal text-neutral-500">解析・公開管理</span>
        </h1>

        <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "総PV", value: stats.views.toLocaleString() },
            { label: "いいね", value: stats.likes.toLocaleString() },
            { label: "ブックマーク", value: stats.bookmarks.toLocaleString() },
            { label: "フォロワー", value: followers.toLocaleString() },
            {
              label: "評価（5段階）",
              value:
                rating.average === null
                  ? "評価なし"
                  : `★ ${rating.average.toFixed(1)}（${rating.count}件）`,
            },
          ].map((item) => (
            <div key={item.label} className="border border-neutral-800 bg-neutral-900 px-4 py-3">
              <p className="text-[11px] text-neutral-500">{item.label}</p>
              <p className="mt-1 text-xl font-bold text-neutral-50">{item.value}</p>
            </div>
          ))}
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-semibold text-neutral-200">日別PV（直近30日）</h2>
          {daily.length === 0 ? (
            <p className="mt-2 text-xs text-neutral-500">
              まだPVがありません。公開ページが読まれるとここに集計されます。
            </p>
          ) : (
            <div className="mt-3 flex h-28 items-end gap-0.5 border-b border-neutral-800">
              {daily.map((row) => (
                <div key={row.date} className="group relative flex-1" title={`${row.date}: ${row.count} PV`}>
                  <div
                    className="bg-emerald-700/80 transition-colors group-hover:bg-emerald-500"
                    style={{ height: `${Math.max(4, (row.count / maxDaily) * 100)}px` }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-semibold text-neutral-200">話別PVと到達率</h2>
          <p className="mt-1 text-[11px] text-neutral-500">
            到達率は「その話のPV ÷ 第1話のPV」。どこで読者が離れたかの目安になります。
          </p>
          {leaves.length === 0 ? (
            <p className="mt-2 text-xs text-neutral-500">話がまだありません。</p>
          ) : (
            <table className="mt-3 w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-700 text-left text-neutral-400">
                  <th className="py-2 pr-3 font-medium">話</th>
                  <th className="py-2 pr-3 font-medium">PV</th>
                  <th className="py-2 font-medium">到達率</th>
                </tr>
              </thead>
              <tbody>
                {leaves.map((unit, index) => {
                  const views = unitViews.get(unit.id) ?? 0;
                  const rate = firstLeafViews > 0 ? Math.round((views / firstLeafViews) * 100) : null;
                  return (
                    <tr key={unit.id} className="border-b border-neutral-800">
                      <td className="py-2 pr-3 text-neutral-200">
                        {index + 1}. {unit.title || "(無題)"}
                      </td>
                      <td className="py-2 pr-3 text-neutral-300">
                        {unit.visibility === "public" ? "公開中" : "非公開"}
                      </td>
                      <td className="py-2 pr-3 text-neutral-300">{views.toLocaleString()}</td>
                      <td className="py-2 text-neutral-300">{rate === null ? "—" : `${rate}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <AuthorHub
          workId={work.id}
          workVisibility={work.visibility}
          units={leaves.map((unit) => ({
            id: unit.id,
            title: unit.title,
            visibility: unit.visibility,
            publishAt: unit.publishAt,
          }))}
          initialActivity={activity.map((post) => ({
            id: post.id,
            body: post.body,
            createdAt: post.createdAt,
          }))}
        />
      </main>
    </div>
  );
}
