import Link from "next/link";

/** 公開ページ共通のフッター */
export function PublicFooter() {
  return (
    <footer className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-800 pt-4 text-[11px] text-neutral-500">
      <Link href="/" className="motion-link hover:text-neutral-300" aria-label="Novellm トップ">
        © Novellm
      </Link>
      <Link href="/explore" className="motion-link hover:text-neutral-300">
        Novellmの公開作品
      </Link>
      <Link href="/pricing" className="motion-link hover:text-neutral-300">
        料金
      </Link>
      <Link href="/help" className="motion-link hover:text-neutral-300">
        ヘルプ
      </Link>
      <Link href="/terms" className="motion-link hover:text-neutral-300">
        利用規約
      </Link>
      <Link href="/privacy" className="motion-link hover:text-neutral-300">
        プライバシーポリシー
      </Link>
      <Link href="/legal" className="motion-link hover:text-neutral-300">
        特定商取引法に基づく表記
      </Link>
      <Link href="/contact" className="motion-link hover:text-neutral-300">
        お問い合わせ
      </Link>
    </footer>
  );
}
