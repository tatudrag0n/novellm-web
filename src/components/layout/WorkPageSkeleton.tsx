import { AppHeader } from "./AppHeader";

/** 作品内ページの共通スケルトン。遷移直後に表示して待ち時間を感じにくくする */
export function WorkPageSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-6">
        <div className="mb-4 h-5 w-52 animate-pulse rounded bg-neutral-800" />
        <div className="mb-4 flex gap-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-7 w-20 animate-pulse rounded bg-neutral-900" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-neutral-900" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-xl bg-neutral-900" />
        </div>
      </main>
    </div>
  );
}
