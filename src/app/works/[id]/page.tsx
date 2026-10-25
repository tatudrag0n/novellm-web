import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkEditor } from "@/components/works/WorkEditor";
import { getCurrentUserId } from "@/lib/auth";
import { getDocForOwnedUnit, getWork, listUnitsForWork } from "@/lib/works/store";

export default async function WorkPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const work = await getWork(userId, id);
  if (!work) notFound();
  const units = await listUnitsForWork(id);
  // 最初の話の本文をサーバー側で渡し、クライアントの追加往復をなくす
  const initialDoc = units[0] ? await getDocForOwnedUnit(units[0].id) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <WorkEditor work={work} initialUnits={units} initialDoc={initialDoc} />
    </div>
  );
}
