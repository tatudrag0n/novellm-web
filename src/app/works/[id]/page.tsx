import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkEditor } from "@/components/works/WorkEditor";
import { getCurrentUserId } from "@/lib/auth";
import { getWork, listUnits } from "@/lib/works/store";

export const instant = false;

export default async function WorkPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  const work = await getWork(userId, id);
  if (!work) notFound();
  const units = await listUnits(userId, id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <WorkEditor work={work} initialUnits={units} />
    </div>
  );
}
