import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getCurrentUserId } from "@/lib/auth";
import { listProviders } from "@/lib/byok/store";
import { ProviderSettings } from "@/components/byok/ProviderSettings";

/** 管理画面はリクエスト時に DB を読むため、ブロッキングルートを許可する */
export const instant = false;

export default async function AiSettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");

  const session = await auth();
  const providers = await listProviders(userId);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href="/"
          className="rounded-md px-2.5 py-1.5 text-sm text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          ← 戻る
        </Link>
        <h1 className="text-xl font-bold">AI プロバイダー設定</h1>
        <div className="ml-auto flex items-center gap-2">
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
              className="rounded-md px-2.5 py-1.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              ログアウト
            </button>
          </form>
        </div>
      </div>
      <ProviderSettings initialProviders={providers} />
    </main>
  );
}
