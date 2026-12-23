import { notFound, redirect } from "next/navigation";
import { WorkChat } from "@/components/chat/WorkChat";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { getCurrentUserId } from "@/lib/auth";
import { getChatHistory } from "@/lib/chat/history-store";
import { listCharactersForWork } from "@/lib/characters/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getWork, listUnitsForWork } from "@/lib/works/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";

export default async function WorkChatPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const [work, units, characters, terms, timeline, documents, chatHistory] = await Promise.all([
    getWork(userId, id),
    listUnitsForWork(id),
    listCharactersForWork(id),
    listTermsForWork(id),
    listTimelineForWork(id),
    listSettingDocumentsForWork(id),
    // 履歴が読めなくてもチャット自体は開けるようにする
    getChatHistory(userId, id).catch(() => []),
  ]);
  if (!work) notFound();

  return (
    // 画面全体をビューポート高に固定し、スクロールは WorkChat 内の履歴領域だけに閉じる。
    // 入力欄を巨大なスクロール文書の末尾に置くと、iOS WebKit がキー入力のたびに
    // スクロール領域全体の再描画・キャレット可視化処理を行うため、低性能端末で入力が重くなる。
    <div className="flex h-dvh flex-col">
      <AppHeader />
      <main className="flex w-full min-h-0 flex-1 flex-col px-4 pt-5 sm:px-6 sm:pt-6">
        <div className="mx-auto mb-4 w-full max-w-4xl shrink-0">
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
          initialMessages={chatHistory}
        />
      </main>
    </div>
  );
}
