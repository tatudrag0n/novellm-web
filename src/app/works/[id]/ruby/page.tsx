import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkTabs } from "@/components/layout/WorkTabs";
import { RubyPresetManager } from "@/components/ruby/RubyPresetManager";
import { getCurrentUserId } from "@/lib/auth";
import { ensureDefaultPresets, listRubyPresets } from "@/lib/ruby/store";
import { getWork } from "@/lib/works/store";

export default async function RubyPresetsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;

  const work = await getWork(userId, id);
  if (!work) notFound();

  // 初回アクセス時に初期プリセット（標準・なろう向け・カクヨム向け・英語カタカナルビ）を作る
  await ensureDefaultPresets(userId);
  const presets = await listRubyPresets(userId, id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-3">
          <h1 className="text-lg font-bold">
            {work.title}{" "}
            <span className="text-sm font-normal text-neutral-500">/ ルビ・圏点プリセット</span>
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-neutral-500">
            ルビを振る文字種・圏点のスタイル・語彙辞書をプリセットとして登録できます。
            編集中に選択範囲へまとめて適用できます（世界観用語と人物名の読みも自動で辞書に加わります）。
          </p>
        </div>
        <WorkTabs workId={id} />
        <div className="mt-4">
          <RubyPresetManager workId={id} initialPresets={presets} />
        </div>
      </main>
    </div>
  );
}
