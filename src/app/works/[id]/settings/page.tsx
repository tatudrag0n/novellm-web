import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { SettingsLibraryManager } from "@/components/settings/SettingsLibraryManager";
import { PlanUpsell } from "@/components/billing/PlanUpsell";
import { getCurrentUserId } from "@/lib/auth";
import { getEffectivePlan } from "@/lib/billing/store";
import { hasFeature } from "@/lib/billing/plans";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getWork } from "@/lib/works/store";

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const [work, documents, plan] = await Promise.all([
    getWork(userId, id),
    listSettingDocumentsForWork(id),
    getEffectivePlan(userId),
  ]);
  if (!work) notFound();
  const allowed = hasFeature(plan, "settings_library");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title} <span className="text-sm font-normal text-neutral-500">/ 設定集</span>
          </h1>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          {allowed ? (
            <SettingsLibraryManager workId={id} initialDocuments={documents} />
          ) : (
            <PlanUpsell
              title="設定集は Light プラン以上で利用できます"
              description="設定資料を取り込んで、人物・世界観・年表・表現集へ AI で自動振り分けできます。"
              requiredPlan="Light"
            />
          )}
        </div>
      </main>
    </div>
  );
}
