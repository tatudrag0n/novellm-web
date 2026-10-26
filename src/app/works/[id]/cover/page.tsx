import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { CoverManager } from "@/components/works/CoverManager";
import { PlanUpsell } from "@/components/billing/PlanUpsell";
import { getCurrentUserId } from "@/lib/auth";
import { getEffectivePlan } from "@/lib/billing/store";
import { hasFeature } from "@/lib/billing/plans";
import { listImagesForWork } from "@/lib/images/store";
import { getWork } from "@/lib/works/store";

export default async function CoverPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const [work, images, plan] = await Promise.all([
    getWork(userId, id),
    listImagesForWork(userId, id),
    getEffectivePlan(userId),
  ]);
  if (!work) notFound();
  const cover = images.find((image) => image.kind === "cover") ?? null;
  const allowed = hasFeature(plan, "image_generation");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title} <span className="text-sm font-normal text-neutral-500">/ 表紙</span>
          </h1>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          {allowed ? (
            <CoverManager workId={id} initialCover={cover} />
          ) : (
            <PlanUpsell
              title="表紙・キャラクター画像は Heavy プラン以上で利用できます"
              description="作品の人物設定・世界観を読み取り、表紙絵やキャラクター画像を AI で生成できます。"
              requiredPlan="Heavy"
            />
          )}
        </div>
      </main>
    </div>
  );
}
