"use client";

import { useCallback, useEffect, useState } from "react";

interface CommentItem {
  id: string;
  userId: string;
  authorName: string;
  body: string;
  parentId: string | null;
  isWorkAuthor: boolean;
  createdAt: string;
}

/** 話ごと・作品ごとの感想欄。返信（作者返信含む）と作者による非表示に対応 */
export function Comments({
  slug,
  workId,
  unitId,
  canModerate = false,
}: {
  slug: string;
  workId: string;
  unitId?: string;
  canModerate?: boolean;
}) {
  const [items, setItems] = useState<CommentItem[]>([]);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "comments", slug, workId, unitId }),
    });
    if (res.ok) {
      const data = (await res.json()) as { comments: CommentItem[] };
      setItems(data.comments);
    }
  }, [slug, workId, unitId]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "comments", slug, workId, unitId }),
    })
      .then(async (res) => {
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { comments: CommentItem[] };
          setItems(data.comments);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug, workId, unitId]);

  const submit = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "comment",
          slug,
          workId,
          unitId,
          parentId: replyTo ?? undefined,
          body,
        }),
      });
      if (res.status === 401) {
        window.location.href = "/signin";
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "投稿に失敗しました");
        return;
      }
      setBody("");
      setReplyTo(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const hide = async (commentId: string) => {
    if (!window.confirm("この感想を非表示にしますか？")) return;
    const res = await fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "comment-hide", slug, workId, commentId }),
    });
    if (res.ok) await load();
  };

  const roots = items.filter((item) => !item.parentId);
  const repliesOf = (id: string) => items.filter((item) => item.parentId === id);

  const renderItem = (item: CommentItem, nested: boolean) => (
    <li key={item.id} className={nested ? "ml-6 border-l border-neutral-800 pl-3" : ""}>
      <div className="py-2">
        <p className="text-[11px] text-neutral-500">
          <span className="text-neutral-300">{item.authorName}</span>
          {item.isWorkAuthor && (
            <span className="ml-1 bg-emerald-900/60 px-1 text-[9px] text-emerald-200">作者</span>
          )}
          <span className="ml-2">{new Date(item.createdAt).toLocaleString("ja-JP")}</span>
        </p>
        <p className="mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-neutral-200">{item.body}</p>
        <p className="mt-1 flex gap-3 text-[10px]">
          <button
            type="button"
            className="text-neutral-500 hover:text-emerald-300"
            onClick={() => setReplyTo(item.id)}
          >
            返信する
          </button>
          {canModerate && (
            <button
              type="button"
              className="text-neutral-600 hover:text-red-300"
              onClick={() => void hide(item.id)}
            >
              非表示にする
            </button>
          )}
        </p>
      </div>
      {repliesOf(item.id).length > 0 && (
        <ul>{repliesOf(item.id).map((reply) => renderItem(reply, true))}</ul>
      )}
    </li>
  );

  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-neutral-200">感想（{items.length}）</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-neutral-500">まだ感想がありません。最初の感想が作者の力になります。</p>
      ) : (
        <ul className="mt-2 divide-y divide-neutral-800 border-y border-neutral-800">
          {roots.map((item) => renderItem(item, false))}
        </ul>
      )}
      <div className="mt-3">
        {replyTo && (
          <p className="mb-1 text-[11px] text-emerald-300">
            返信モード中{" "}
            <button type="button" className="underline" onClick={() => setReplyTo(null)}>
              解除
            </button>
          </p>
        )}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="感想を書く（ログインが必要・1000文字まで）"
          className="w-full border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-emerald-600 focus:outline-none"
        />
        {error && <p className="mt-1 text-[11px] text-red-300">{error}</p>}
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => void submit()}
          className="mt-2 bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
        >
          感想を投稿する
        </button>
      </div>
    </section>
  );
}
