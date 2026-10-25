import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorksManager } from "@/components/works/WorksManager";
import { getCurrentUserId } from "@/lib/auth";
import { listWorks } from "@/lib/works/store";

export const instant = false;

export default async function WorksPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const works = await listWorks(userId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-8">
        <WorksManager initialWorks={works} />
      </main>
    </div>
  );
}
