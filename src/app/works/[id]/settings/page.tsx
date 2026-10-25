import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { SettingsLibraryManager } from "@/components/settings/SettingsLibraryManager";
import { getCurrentUserId } from "@/lib/auth";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getWork } from "@/lib/works/store";

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const [work, documents] = await Promise.all([
    getWork(userId, id),
    listSettingDocumentsForWork(id),
  ]);
  if (!work) notFound();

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
          <SettingsLibraryManager workId={id} initialDocuments={documents} />
        </div>
      </main>
    </div>
  );
}
