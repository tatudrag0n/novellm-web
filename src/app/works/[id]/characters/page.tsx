import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { CharactersManager } from "@/components/characters/CharactersManager";
import { getCurrentUserId } from "@/lib/auth";
import { getEffectivePlan } from "@/lib/billing/store";
import { hasFeature } from "@/lib/billing/plans";
import { listCharactersForWork } from "@/lib/characters/store";
import { listImagesForWork } from "@/lib/images/store";
import { getWork } from "@/lib/works/store";

export default async function CharactersPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  // 作品と一覧を並列で取得して待ち時間を短縮する
  const [work, characters, images, plan] = await Promise.all([
    getWork(userId, id),
    listCharactersForWork(id),
    listImagesForWork(userId, id),
    getEffectivePlan(userId),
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
          <CharactersManager
            workId={id}
            initialCharacters={characters}
            initialImages={images}
            imageEnabled={hasFeature(plan, "image_generation")}
          />
        </div>
      </main>
    </div>
  );
}
