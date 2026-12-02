import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { DialogueSimulator } from "@/components/works/DialogueSimulator";
import { getCurrentUserId } from "@/lib/auth";
import { listCharacters } from "@/lib/characters/store";
import { listDialogueSessions } from "@/lib/dialogue/store";
import { getWork } from "@/lib/works/store";

export const dynamic = "force-dynamic";

/**
 * 人物同士の対話シミュレーション。
 * 人物設定を根拠に AI が会話を生成し、口調の確認や場面の下書きに使える。
 */
export default async function DialoguePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const work = await getWork(userId, id);
  if (!work) notFound();

  const [characters, sessions] = await Promise.all([
    listCharacters(userId, id),
    listDialogueSessions(userId, id),
  ]);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-6">
      <AppHeader />
      <p className="mt-6 text-xs">
        <Link
          href={`/works/${id}`}
          className="text-neutral-400 transition-colors hover:text-emerald-300"
        >
          ← 「{work.title}」の執筆画面へ
        </Link>
      </p>
      <h1 className="mt-3 text-xl font-bold text-neutral-50">対話シミュレーション</h1>
      <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">
        人物設定をもとに、登場人物同士の会話を AI がセリフ形式で生成します。
        口調や関係性の確認、場面の下書きに使えます。生成結果はセッションとして保存され、
        設定資料への保存もできます。
      </p>
      <div className="mt-5 flex-1">
        <DialogueSimulator
          workId={id}
          characters={characters}
          initialSessions={sessions}
        />
      </div>
    </div>
  );
}
