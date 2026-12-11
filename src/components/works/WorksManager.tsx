"use client";

import Link from "next/link";
import { useState } from "react";
import type { WorkRow } from "@/lib/works/types";

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function WorksManager({ initialWorks }: { initialWorks: WorkRow[] }) {
  const [works, setWorks] = useState<WorkRow[]>(initialWorks);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (): Promise<void> => {
    if (title.trim() === "") {
      setError("タイトルを入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/works", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), author: author.trim() }),
      });
      const data = (await res.json()) as { work?: WorkRow; error?: string };
      if (!res.ok || !data.work) throw new Error(data.error ?? "作成に失敗しました");
      setWorks((ws) => [data.work as WorkRow, ...ws]);
      setTitle("");
      setAuthor("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (work: WorkRow): Promise<void> => {
    if (!confirm(`作品「${work.title}」を削除しますか?(本文・履歴も削除されます)`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/works/${work.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setWorks((ws) => ws.filter((w) => w.id !== work.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="order-2 border border-neutral-800 bg-neutral-900/50 p-4 lg:order-1">
        <h2 className="text-sm font-semibold">新規作品</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
          className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1fr_auto]"
        >
          <label className="space-y-0.5 text-xs">
            <span className="text-neutral-500">タイトル</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例: 星喰みの少女"
              className={inputClass}
            />
          </label>
          <label className="space-y-0.5 text-xs">
            <span className="text-neutral-500">作者名(任意)</span>
            <input
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="例: 山田太郎"
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="self-end bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
          >
            {busy ? "処理中…" : "作成"}
          </button>
        </form>
        {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
      </section>

      <section className="order-3 border border-neutral-800 bg-neutral-900/50 p-4 lg:order-2">
        <h2 className="text-sm font-semibold">バックアップ</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
          全作品(本文・履歴・人物・用語・時系列・表現・設定資料)を 1 つの JSON ファイルに書き出せます。
          復元は「バックアップから復元」から行えます。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* JSON をそのままダウンロードする API のため <a download> を使う */}
          <a
            href="/api/works/backup"
            download
            className="border border-emerald-700 bg-emerald-950 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white"
          >
            バックアップ書き出し
          </a>
          <Link
            href="/works/setup"
            className="border border-neutral-700 px-3 py-2 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
          >
            バックアップから復元
          </Link>
        </div>
      </section>

      <section className="order-1 lg:order-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">作品一覧</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            {works.length} 件
          </span>
        </div>
        <ul className="mt-3 space-y-2.5">
          {works.map((work) => (
            <li key={work.id} className="group relative">
              <Link
                href={`/works/${work.id}`}
                className="block border border-neutral-800 bg-neutral-900 px-5 py-4 pb-11 transition-colors hover:border-emerald-700 hover:bg-neutral-800/70 lg:pb-4 lg:pr-24"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{work.title}</span>
                    {work.visibility === "public" && (
                      <span className="shrink-0 border border-emerald-700 bg-emerald-950/50 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        公開中
                      </span>
                    )}
                  </span>
                  <span className="hidden shrink-0 text-xs text-neutral-500 lg:inline">
                    {formatDate(work.updatedAt)}
                  </span>
                </div>
                <div className="mt-1 text-xs text-neutral-500">
                  {work.author || "作者未設定"}
                  <span className="lg:hidden"> ・ {formatDate(work.updatedAt)}</span>
                </div>
              </Link>
              <div className="absolute bottom-3 right-3 flex gap-1">
                <Link
                  href={`/works/${work.id}/dialogue`}
                  className="px-2 py-2 text-xs text-neutral-400 transition-all hover:bg-emerald-950 hover:text-emerald-300"
                >
                  対話シム →
                </Link>
                <Link
                  href={`/works/${work.id}/analytics`}
                  className="px-2 py-2 text-xs text-neutral-400 transition-all hover:bg-emerald-950 hover:text-emerald-300"
                >
                  解析・公開管理 →
                </Link>
              </div>
              <button
                type="button"
                onClick={() => void remove(work)}
                className="absolute right-3 top-3 px-2 py-2 text-xs text-red-400 opacity-60 transition-all hover:bg-red-950/40 hover:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
              >
                削除
              </button>
            </li>
          ))}
          {works.length === 0 && (
            <li className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-10 text-center text-xs text-neutral-500">
              作品がありません。上のフォームから作成してください。
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
