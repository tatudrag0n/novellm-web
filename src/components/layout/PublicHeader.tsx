import Link from "next/link";
import { AuthNav } from "./AuthNav";
import { BrandLogo } from "./BrandLogo";
import { ThemeToggle } from "./ThemeToggle";

const navLinkClass =
  "motion-link whitespace-nowrap px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200";

function NavLinks() {
  return (
    <>
      <Link href="/explore" className={navLinkClass}>
        公開作品
      </Link>
      <Link href="/pricing" className={navLinkClass}>
        料金
      </Link>
      <Link href="/help" className={navLinkClass}>
        ヘルプ
      </Link>
    </>
  );
}

/** 公開ページ（トップ・公開作品・作品ページ・料金・ヘルプ等）共通のヘッダー */
export function PublicHeader() {
  return (
    <header className="flex flex-wrap items-center gap-2">
      <Link href="/" className="flex items-center gap-2" aria-label="Novellm トップ">
        <BrandLogo className="h-7 w-auto sm:h-8" />
      </Link>
      <nav className="ml-auto hidden items-center gap-1 text-xs sm:flex">
        <NavLinks />
      </nav>
      <div className="ml-auto flex items-center gap-1 text-xs sm:ml-0">
        <AuthNav />
        <ThemeToggle />
      </div>
      <nav className="flex w-full items-center gap-1 text-xs sm:hidden">
        <NavLinks />
      </nav>
    </header>
  );
}
