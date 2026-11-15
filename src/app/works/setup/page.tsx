import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { getCurrentUserId } from "@/lib/auth";
import { SetupRestore } from "./SetupRestore";

export const metadata = { title: "バックアップから復元 | novellm" };

export default async function WorksSetupPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-8">
        <SetupRestore />
      </main>
    </div>
  );
}
