import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getCurrentUserId } from "@/lib/auth";
import { listProviders } from "@/lib/byok/store";
import { getAiMode } from "@/lib/ai/settings";
import { getAiUsage } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { AiModeSettings } from "@/components/byok/AiModeSettings";
import { ThemeToggle } from "@/components/layout/ThemeToggle";


export default async function AiSettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");

  const session = await auth();
  const [providers, rawMode, plan, usage] = await Promise.all([
    listProviders(userId),
    getAiMode(userId),
    getEffectivePlan(userId),
    getAiUsage(userId),
  ]);
  const mode = plan === "free" ? "byok" : rawMode;
  if (plan === "free" && rawMode !== "byok") {
    await (await import("@/lib/ai/settings")).setAiMode(userId, "byok");
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link
          href="/"
          className="px-2.5 py-1.5 text-sm text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          ← 戻る
        </Link>
        <h1 className="text-xl font-bold">AI 設定</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ThemeToggle />
          <span className="max-w-[16rem] truncate text-[11px] text-neutral-500">
            {session?.user?.email ?? "開発ユーザー"}
          </span>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              className="px-2.5 py-1.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              ログアウト
            </button>
          </form>
        </div>
      </div>
      <AiModeSettings
        initialMode={mode}
        plan={plan}
        usage={usage}
        providers={providers}
      />
    </main>
  );
}
