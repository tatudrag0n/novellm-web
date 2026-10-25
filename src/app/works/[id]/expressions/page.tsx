import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { ExpressionsManager } from "@/components/expressions/ExpressionsManager";
import { getCurrentUserId } from "@/lib/auth";
import { listExpressionsForWork } from "@/lib/expressions/store";
import { getWork, listUnitsForWork } from "@/lib/works/store";

export default async function ExpressionsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  // 作品・表現・話を並列で取得して待ち時間を短縮する
  const [work, expressions, units] = await Promise.all([
    getWork(userId, id),
    listExpressionsForWork(id),
    listUnitsForWork(id),
  ]);
  if (!work) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title} <span className="text-sm font-normal text-neutral-500">/ 表現集</span>
          </h1>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          <ExpressionsManager workId={id} units={units} initialExpressions={expressions} />
        </div>
      </main>
    </div>
  );
}
