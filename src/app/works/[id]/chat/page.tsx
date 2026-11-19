import { notFound, redirect } from "next/navigation";
import { WorkChat } from "@/components/chat/WorkChat";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { getCurrentUserId } from "@/lib/auth";
import { listCharactersForWork } from "@/lib/characters/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getWork, listUnitsForWork } from "@/lib/works/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";

export default async function WorkChatPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const [work, units, characters, terms, timeline, documents] = await Promise.all([
    getWork(userId, id),
    listUnitsForWork(id),
    listCharactersForWork(id),
    listTermsForWork(id),
    listTimelineForWork(id),
    listSettingDocumentsForWork(id),
  ]);
  if (!work) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="w-full flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto mb-4 w-full max-w-4xl">
          <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h1 className="text-lg font-bold">{work.title}</h1>
            <span className="text-sm text-neutral-500">/ AIチャット</span>
          </div>
          <WorkTabs workId={id} />
        </div>
        <WorkChat
          work={work}
          units={units}
          characters={characters}
          terms={terms}
          timeline={timeline}
          documents={documents}
        />
      </main>
    </div>
  );
}
