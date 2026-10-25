import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { WorldManager } from "@/components/world/WorldManager";
import { getCurrentUserId } from "@/lib/auth";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";
import { getWork } from "@/lib/works/store";

export default async function WorldPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  // 作品・用語・年表を並列で取得して待ち時間を短縮する
  const [work, terms, timeline] = await Promise.all([
    getWork(userId, id),
    listTermsForWork(id),
    listTimelineForWork(id),
  ]);
  if (!work) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title}{" "}
            <span className="text-sm font-normal text-neutral-500">/ 世界観・時系列</span>
          </h1>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          <WorldManager workId={id} initialTerms={terms} initialTimeline={timeline} />
        </div>
      </main>
    </div>
  );
}
