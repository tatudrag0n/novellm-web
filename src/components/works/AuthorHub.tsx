"use client";

import { useState } from "react";

interface HubUnit {
  id: string;
  title: string;
  publishAt: string | null;
}

interface HubActivity {
  id: string;
  body: string;
  createdAt: string;
}

/** 作者ダッシュボード下部: 予約投稿の管理と近況ノート投稿 */
export function AuthorHub({
  workId,
  units,
  initialActivity,
}: {
  workId: string;
  units: HubUnit[];
  initialActivity: HubActivity[];
}) {
  const [schedule, setSchedule] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      units.map((unit) => [unit.id, unit.publishAt ? toLocalInputValue(unit.publishAt) : ""]),
    ),
  );
  const [savedUnit, setSavedUnit] = useState<string | null>(null);
  const [activity, setActivity] = useState<HubActivity[]>(initialActivity);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const saveSchedule = async (unitId: string) => {
    const value = schedule[unitId] ?? "";
    setError("");
    const res = await fetch(`/api/units/${unitId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publishAt: value ? new Date(value).toISOString() : null,
      }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error ?? "予約の保存に失敗しました");
      return;
    }
    setSavedUnit(unitId);
    setTimeout(() => setSavedUnit((current) => (current === unitId ? null : current)), 2000);
  };

  const postActivity = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/works/${workId}/activity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = (await res.json()) as {
        post?: { id: string; body: string; createdAt: string };
        error?: string;
      };
      if (!res.ok || !data.post) {
        setError(data.error ?? "近況の投稿に失敗しました");
        return;
      }
      setActivity((prev) => [data.post!, ...prev]);
      setBody("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="mt-10">
        <h2 className="text-sm font-semibold text-neutral-200">全文エクスポート（移行・保全）</h2>
        <p className="mt-1 text-[11px] text-neutral-500">
          全話を並び順に連結してダウンロードします。作品データはあなたのものです。他サービスへの移行にも使えます。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { format: "txt", label: "テキスト (.txt)" },
            { format: "kakuyomu", label: "カクヨム記法" },
            { format: "narou", label: "なろう記法" },
            { format: "md", label: "Markdown" },
          ].map((item) => (
            <a
              key={item.format}
              href={`/api/works/${workId}/export?format=${item.format}`}
              className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-200"
            >
              {item.label}
            </a>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-neutral-200">予約投稿</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
          話ごとに公開時刻を設定できます（分単位）。時刻が来るまで、その話は公開ページに表示されず本文も読めません。
          空欄は即時公開です。公開状態（作品の公開設定）が「公開」になっている必要があります。
        </p>
        {units.length === 0 ? (
          <p className="mt-2 text-xs text-neutral-500">話がまだありません。</p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-800 border-y border-neutral-800">
            {units.map((unit, index) => (
              <li key={unit.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-0 flex-1 truncate text-xs text-neutral-200">
                  {index + 1}. {unit.title || "(無題)"}
                </span>
                <input
                  type="datetime-local"
                  value={schedule[unit.id] ?? ""}
                  onChange={(e) =>
                    setSchedule((prev) => ({ ...prev, [unit.id]: e.target.value }))
                  }
                  className="border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-100 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void saveSchedule(unit.id)}
                  className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-200"
                >
                  {savedUnit === unit.id ? "保存しました" : "設定する"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-neutral-200">近況ノート</h2>
        <p className="mt-1 text-[11px] text-neutral-500">
          更新告知や休載連絡に。公開ページ（作品ページ下部）に表示されます。
        </p>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="近況を書く（2000文字まで）"
          className="mt-3 w-full border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => void postActivity()}
          className="mt-2 bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
        >
          近況を投稿する
        </button>
        {error && <p className="mt-2 text-[11px] text-red-300">{error}</p>}
        {activity.length > 0 && (
          <ul className="mt-4 space-y-2">
            {activity.map((post) => (
              <li key={post.id} className="border border-neutral-800 bg-neutral-900 px-4 py-3">
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-neutral-200">{post.body}</p>
                <p className="mt-1 text-[10px] text-neutral-500">
                  {new Date(post.createdAt).toLocaleString("ja-JP")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function toLocalInputValue(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
