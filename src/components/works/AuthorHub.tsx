"use client";

import { useState } from "react";

interface HubUnit {
  id: string;
  title: string;
  visibility: "private" | "public";
  publishAt: string | null;
}

interface HubActivity {
  id: string;
  body: string;
  createdAt: string;
}

/** 作者ダッシュボード下部: 話ごとの公開・予約投稿の管理と近況ノート投稿 */
export function AuthorHub({
  workId,
  workVisibility,
  units,
  initialActivity,
}: {
  workId: string;
  workVisibility: "private" | "public";
  units: HubUnit[];
  initialActivity: HubActivity[];
}) {
  const [visibility, setVisibility] = useState<Record<string, "private" | "public">>(() =>
    Object.fromEntries(units.map((unit) => [unit.id, unit.visibility])),
  );
  const [toggling, setToggling] = useState<string | null>(null);
  const [error, setError] = useState("");

  const toggleVisibility = async (unitId: string, next: "private" | "public") => {
    setError("");
    setToggling(unitId);
    try {
      const res = await fetch(`/api/units/${unitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: next }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? "公開状態の変更に失敗しました");
        return;
      }
      setVisibility((prev) => ({ ...prev, [unitId]: next }));
    } finally {
      setToggling(null);
    }
  };

  const setAllVisibility = async (next: "private" | "public") => {
    for (const unit of units) {
      if (visibility[unit.id] !== next) await toggleVisibility(unit.id, next);
    }
  };
  const [schedule, setSchedule] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      units.map((unit) => [unit.id, unit.publishAt ? toLocalInputValue(unit.publishAt) : ""]),
    ),
  );
  const [savedUnit, setSavedUnit] = useState<string | null>(null);
  const [activity, setActivity] = useState<HubActivity[]>(initialActivity);
  const [body, setBody] = useState("");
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
              className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300"
            >
              {item.label}
            </a>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-neutral-200">話ごとの公開と予約投稿</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
          話ごとに公開/非公開を切り替えられます。非公開の話は、作品が公開中でも目次・本文・証明の対象から外れます。
          予約時刻を設定すると、その時刻が来るまで公開されません（空欄は即時）。
          {workVisibility !== "public" &&
            " いま作品自体が非公開なので、話を公開にしても公開ページには出ません。作品の公開設定も「公開」にしてください。"}
        </p>
        {units.length === 0 ? (
          <p className="mt-2 text-xs text-neutral-500">話がまだありません。</p>
        ) : (
          <>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={toggling !== null}
                onClick={() => void setAllVisibility("public")}
                className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-50"
              >
                全話を公開する
              </button>
              <button
                type="button"
                disabled={toggling !== null}
                onClick={() => void setAllVisibility("private")}
                className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-50"
              >
                全話を非公開にする
              </button>
            </div>
            <ul className="mt-3 divide-y divide-neutral-800 border-y border-neutral-800">
              {units.map((unit, index) => {
                const isPublic = visibility[unit.id] === "public";
                return (
                  <li key={unit.id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-xs text-neutral-200">
                      {index + 1}. {unit.title || "(無題)"}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 text-[10px] ${
                        isPublic
                          ? "bg-emerald-950 text-emerald-300"
                          : "bg-neutral-800 text-neutral-400"
                      }`}
                    >
                      {isPublic ? "公開中" : "非公開"}
                    </span>
                    <button
                      type="button"
                      disabled={toggling !== null}
                      onClick={() =>
                        void toggleVisibility(unit.id, isPublic ? "private" : "public")
                      }
                      className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-50"
                    >
                      {toggling === unit.id
                        ? "変更中…"
                        : isPublic
                          ? "非公開にする"
                          : "公開する"}
                    </button>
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
                      className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300"
                    >
                      {savedUnit === unit.id ? "保存しました" : "予約を設定"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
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
          className="mt-3 w-full border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-emerald-600 focus:outline-none"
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
