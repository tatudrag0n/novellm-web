import Link from "next/link";
import { getCurrentUserId } from "@/lib/auth";
import { listProviders } from "@/lib/byok/store";
import { ProviderSettings } from "@/components/byok/ProviderSettings";

/** 管理画面はリクエスト時に DB を読むため、ブロッキングルートを許可する */
export const instant = false;

export default async function AiSettingsPage() {
  const userId = await getCurrentUserId();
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
      </div>
      <ProviderSettings initialProviders={providers} />
    </main>
  );
}
