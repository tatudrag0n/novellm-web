import Link from "next/link";
import { auth, signOut } from "@/auth";
import { ThemeToggle } from "./ThemeToggle";

export async function AppHeader() {
  const session = await auth();
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-neutral-800 px-4 py-2.5 sm:px-6">
      <Link href="/works" className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-emerald-600 text-[13px] font-bold text-white">
          N
        </span>
        <span className="text-sm font-semibold tracking-wide">Novellm</span>
      </Link>
      <nav className="ml-2 flex gap-1 text-xs">
        <Link
          href="/works"
          className="rounded-md px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          作品一覧
        </Link>
        <Link
          href="/settings/ai"
          className="rounded-md px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          AI設定
        </Link>
        <Link
          href="/settings/billing"
          className="rounded-md px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          プラン
        </Link>
        <Link
          href="/settings/security"
          className="rounded-md px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
        >
          セキュリティ
        </Link>
      </nav>
      <div className="ml-auto flex items-center gap-2">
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
            className="rounded-md px-2.5 py-1.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            ログアウト
          </button>
        </form>
      </div>
    </header>
  );
}
