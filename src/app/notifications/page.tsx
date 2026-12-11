import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { getCurrentUserId } from "@/lib/auth";
import { listNotifications, markAllNotificationsRead } from "@/lib/social/store";
import { getPublicWorkById } from "@/lib/works/publishing";

export const dynamic = "force-dynamic";

const KIND_ICON: Record<string, string> = {
  comment: "💬",
  reply: "↩️",
  like: "♥",
  follow: "👤",
  update: "📖",
};

export default async function NotificationsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const items = await listNotifications(userId);
  // 表示した時点で既読にする
  await markAllNotificationsRead(userId);

  const links = new Map<string, string>();
  for (const item of items) {
    if (item.workId && !links.has(item.workId)) {
      const work = await getPublicWorkById(item.workId);
      if (work) {
        links.set(
          item.workId,
          item.unitId ? `/read/${work.slug}/${item.unitId}` : `/read/${work.slug}`,
        );
      }
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-lg font-bold text-neutral-50">通知</h1>
        {items.length === 0 ? (
          <p className="mt-6 border border-dashed border-neutral-700 px-6 py-10 text-center text-xs text-neutral-500">
            まだ通知がありません。感想・いいね・フォロー・フォロー中作品の更新がここに届きます。
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-neutral-800 border-y border-neutral-800">
            {items.map((item) => {
              const href = item.workId ? links.get(item.workId) : undefined;
              const inner = (
                <span className="flex items-start gap-3 px-2 py-3">
                  <span aria-hidden>{KIND_ICON[item.kind] ?? "🔔"}</span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-xs leading-relaxed ${
                        item.isRead ? "text-neutral-400" : "font-medium text-neutral-100"
                      }`}
                    >
                      {item.message}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-neutral-500">
                      {new Date(item.createdAt).toLocaleString("ja-JP")}
                    </span>
                  </span>
                  {!item.isRead && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />}
                </span>
              );
              return (
                <li key={item.id} className={item.isRead ? "" : "bg-neutral-900/60"}>
                  {href ? (
                    <Link href={href} className="block transition-colors hover:bg-neutral-800/60">
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
