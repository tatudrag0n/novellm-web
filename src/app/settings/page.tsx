import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { getCurrentUserId } from "@/lib/auth";
import { isSiteOwner } from "@/lib/billing/store";

type SettingsCard = {
  href: string;
  title: string;
  description: string;
  ownerOnly?: boolean;
};

const CARDS: readonly SettingsCard[] = [
  {
    href: "/settings/ai",
    title: "AI設定",
    description: "生成プロバイダ・APIキー・利用状況を管理します。",
  },
  {
    href: "/settings/billing",
    title: "プランとお支払い",
    description: "現在のプランと支払い方法を確認します。",
  },
  {
    href: "/settings/security",
    title: "セキュリティ",
    description: "パスキー・パスワード・復旧コードを管理します。",
  },
  {
    href: "/settings/account",
    title: "アカウント",
    description: "メールアドレスなどのアカウント情報を確認します。",
  },
  {
    href: "/settings/site",
    title: "サイトレイアウト",
    description: "サイト全体のヘッダーと作品ページのタブを編集します。",
    ownerOnly: true,
  },
];

export default async function SettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");

  const isOwner = await isSiteOwner(userId);
  const cards = CARDS.filter((card) => !card.ownerOnly || isOwner);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4">
          <h1 className="text-lg font-bold">設定</h1>
          <p className="mt-1 text-[11px] text-neutral-500">
            アカウント・AI・サイトの設定をまとめて管理します。
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="group border border-neutral-800 bg-neutral-900/60 p-4 transition-colors hover:border-neutral-700 hover:bg-neutral-800/60"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-neutral-200 group-hover:text-neutral-100">
                  {card.title}
                </span>
                {card.ownerOnly ? (
                  <span className="border border-emerald-900/60 px-1.5 py-0.5 text-[10px] text-emerald-400">
                    管理者
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] text-neutral-500">
                {card.description}
              </p>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
