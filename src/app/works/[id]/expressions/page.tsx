import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { ExpressionsManager } from "@/components/expressions/ExpressionsManager";
import { getCurrentUserId } from "@/lib/auth";
import { listExpressions } from "@/lib/expressions/store";
import { getWork, listUnits } from "@/lib/works/store";

export const instant = false;

export default async function ExpressionsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const work = await getWork(userId, id);
  if (!work) notFound();
  const [expressions, units] = await Promise.all([
    listExpressions(userId, id),
    listUnits(userId, id),
  ]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4 flex items-center gap-3">
          <Link
            href={`/works/${id}`}
            className="rounded-md px-2.5 py-1.5 text-sm text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            ← 本文へ
          </Link>
          <h1 className="text-lg font-bold">
            {work.title} <span className="text-sm font-normal text-neutral-500">/ 表現集</span>
          </h1>
        </div>
        <ExpressionsManager workId={id} units={units} initialExpressions={expressions} />
      </main>
    </div>
  );
}
