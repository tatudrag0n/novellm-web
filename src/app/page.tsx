import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-emerald-600 text-sm font-bold text-white">
          N
        </div>
        <h1 className="text-2xl font-semibold tracking-wide">Novellm</h1>
        <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
          Web preview
        </span>
      </div>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-neutral-400">
        AI 支援の小説執筆ワークスペース。AI は BYOK(持ち込みキー)方式で、
        Sarashina / OpenCode Go / OpenAI / Anthropic などの API キーを登録して利用します。
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/works"
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
        >
          作品一覧へ
        </Link>
        <Link
          href="/settings/ai"
          className="rounded-md border border-neutral-700 bg-neutral-900 px-4 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
        >
          AI プロバイダーを設定
        </Link>
        <a
          href="https://github.com/tatudrag0n/novellm"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-md border border-neutral-700 bg-neutral-900 px-4 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
        >
          デスクトップ版
        </a>
      </div>
    </main>
  );
}
