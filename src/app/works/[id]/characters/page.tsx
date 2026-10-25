import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { CharactersManager } from "@/components/characters/CharactersManager";
import { getCurrentUserId } from "@/lib/auth";
import { listCharactersForWork } from "@/lib/characters/store";
import { getWork } from "@/lib/works/store";

export default async function CharactersPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  // 作品と一覧を並列で取得して待ち時間を短縮する
  const [work, characters] = await Promise.all([
    getWork(userId, id),
    listCharactersForWork(id),
  ]);
  if (!work) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title} <span className="text-sm font-normal text-neutral-500">/ 人物設定</span>
          </h1>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          <CharactersManager workId={id} initialCharacters={characters} />
        </div>
      </main>
    </div>
  );
}
