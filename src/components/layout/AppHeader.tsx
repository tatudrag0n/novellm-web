import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { auth, signOut } from "@/auth";
import { getSiteSettings } from "@/lib/site-settings/store";
import {
  DEFAULT_SITE_SETTINGS,
  HEADER_NAV_HREF,
  visibleHeaderNav,
} from "@/lib/site-settings/types";
import { ThemeToggle } from "./ThemeToggle";
import { getCurrentUserId } from "@/lib/auth";
import { isSiteOwner } from "@/lib/billing/store";
import { countUnreadNotifications } from "@/lib/social/store";

/**
 * 全ページ共通のヘッダー。
 *
 * ブランド名・ナビ項目は管理画面の「サイト設定」から読む（既定値は現行と同じ並び）。
 * サーバーコンポーネントのままなので、呼び出し側は従来どおり `<AppHeader />` でよい。
 */
export async function AppHeader() {
  const [session, settings] = await Promise.all([auth(), getSiteSettings()]);
  const userId = await getCurrentUserId();
  // 判定に失敗してもヘッダーは描画する(管理リンクが出ないだけ)
  const isOwner = userId ? await isSiteOwner(userId).catch(() => false) : false;
  const unread = userId ? await countUnreadNotifications(userId).catch(() => 0) : 0;
  const navItems = visibleHeaderNav(settings);
  // ロゴ画像自体が「Novellm」の文字を描いているため、既定名のときは文字を重ねない。
  // 管理画面でサイト名を変えたときだけ、ロゴの横にテキストで出す。
  const showSiteName = settings.siteName !== DEFAULT_SITE_SETTINGS.siteName;

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-neutral-800 px-4 py-2.5 sm:px-6">
      <Link href="/works" aria-label={settings.siteName} className="flex items-center gap-2">
        <BrandLogo className="h-7 w-auto" />
        {showSiteName ? (
          <span className="text-sm font-semibold tracking-wide">{settings.siteName}</span>
        ) : null}
      </Link>
      <nav className="order-3 flex w-full gap-1 overflow-x-auto text-xs sm:order-none sm:w-auto sm:overflow-visible">
        {navItems.map((item) => (
          <Link
            key={item.key}
            href={HEADER_NAV_HREF[item.key]}
            className="whitespace-nowrap px-2.5 py-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            {item.label}
          </Link>
        ))}
        {/* スマホでは右クラスタが入り切らないため、サイト設定とログアウトをナビ行の末尾にも置く */}
        {isOwner && (
          <Link
            href="/settings/site"
            className="whitespace-nowrap px-2.5 py-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200 sm:hidden"
          >
            サイト設定
          </Link>
        )}
        <form
          className="sm:hidden"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button
            type="submit"
            className="whitespace-nowrap px-2.5 py-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            ログアウト
          </button>
        </form>
      </nav>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {isOwner && (
          <Link
            href="/settings/site"
            className="hidden whitespace-nowrap border border-neutral-700 px-2 py-2 text-xs text-neutral-200 transition-colors hover:border-neutral-500 hover:bg-neutral-800 sm:block"
            title="サイトレイアウトを編集(管理者)"
          >
            サイト設定
          </Link>
        )}
        {userId && (
          <Link
            href="/notifications"
            className="relative whitespace-nowrap px-2.5 py-2 text-xs text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
            title="通知"
          >
            🔔
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 bg-red-600 px-1 text-[9px] font-bold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
        )}
        <ThemeToggle />
        <span className="hidden max-w-[10rem] truncate text-[11px] text-neutral-500 sm:inline sm:max-w-[16rem]">
          {session?.user?.email ?? "開発ユーザー"}
        </span>
        <form
          className="hidden sm:block"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button
            type="submit"
            className="whitespace-nowrap px-2.5 py-2 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            ログアウト
          </button>
        </form>
      </div>
    </header>
  );
}
