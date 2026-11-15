import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { SiteLayoutManager } from "@/components/settings/SiteLayoutManager";
import { getCurrentUserId } from "@/lib/auth";
import { isSiteOwner } from "@/lib/billing/store";
import { getSiteSettings } from "@/lib/site-settings/store";

export default async function SiteLayoutSettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");

  const isOwner = await isSiteOwner(userId);
  const settings = isOwner ? await getSiteSettings() : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4">
          <h1 className="text-lg font-bold">サイトレイアウト</h1>
          <p className="mt-1 text-[11px] text-neutral-500">
            サイト全体のヘッダー（サイト名・ナビ）と、作品ページのタブを編集します。保存するとすぐに反映されます。
          </p>
        </div>

        {settings ? (
          <SiteLayoutManager initialSettings={settings} />
        ) : (
          <div className="border border-neutral-800 bg-neutral-900/60 p-4">
            <h2 className="text-xs font-semibold text-neutral-200">
              この画面は管理者のみ利用できます
            </h2>
            <p className="mt-1 text-[11px] text-neutral-500">
              サイトレイアウトの編集はサイト所有者のアカウントでのみ行えます。必要な場合は管理者にご連絡ください。
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
