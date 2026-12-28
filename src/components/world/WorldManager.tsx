"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useCallback, useMemo, useState } from "react";
import { useAutosave } from "@/lib/hooks/use-autosave";
import type { TimelinePointRow, WorldTermRow } from "@/lib/world/types";

type Tab = "terms" | "timeline";

interface TermForm {
  id: string | null;
  term: string;
  reading: string;
  category: string;
  description: string;
  notes: string;
}

interface PointForm {
  id: string | null;
  title: string;
  dateLabel: string;
  description: string;
}

const EMPTY_TERM: TermForm = {
  id: null,
  term: "",
  reading: "",
  category: "",
  description: "",
  notes: "",
};

const EMPTY_POINT: PointForm = {
  id: null,
  title: "",
  dateLabel: "",
  description: "",
};

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

/** 保存 API へ渡す形に整える(用語) */
function termPayload(state: TermForm) {
  return {
    term: state.term.trim(),
    reading: state.reading.trim(),
    category: state.category.trim(),
    description: state.description,
    notes: state.notes,
  };
}

/** 保存 API へ渡す形に整える(年表) */
function pointPayload(state: PointForm) {
  return {
    title: state.title.trim(),
    dateLabel: state.dateLabel.trim(),
    description: state.description,
  };
}

export function WorldManager({
  workId,
  initialTerms,
  initialTimeline,
}: {
  workId: string;
  initialTerms: WorldTermRow[];
  initialTimeline: TimelinePointRow[];
}) {
  const [tab, setTab] = useState<Tab>("terms");
  const [terms, setTerms] = useState<WorldTermRow[]>(initialTerms);
  const [timeline, setTimeline] = useState<TimelinePointRow[]>(initialTimeline);
  const [termForm, setTermForm] = useState<TermForm | null>(null);
  const [pointForm, setPointForm] = useState<PointForm | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patchTerm = (p: Partial<TermForm>): void =>
    setTermForm((f) => (f ? { ...f, ...p } : f));
  const patchPoint = (p: Partial<PointForm>): void =>
    setPointForm((f) => (f ? { ...f, ...p } : f));

  const filteredTerms = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === "") return terms;
    return terms.filter(
      (t) =>
        t.term.toLowerCase().includes(q) ||
        t.reading.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [terms, query]);

  /** 既存の保存処理。自動保存と手動保存の両方から使う(用語) */
  const persistTerm = useCallback(
    async (state: TermForm, keepalive = false): Promise<WorldTermRow> => {
      const res = await fetch(
        state.id ? `/api/world/terms/${state.id}` : `/api/works/${workId}/world/terms`,
        {
          method: state.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(termPayload(state)),
          keepalive,
        },
      );
      const data = (await res.json()) as { term?: WorldTermRow; error?: string };
      if (!res.ok || !data.term) throw new Error(data.error ?? "保存に失敗しました");
      return data.term;
    },
    [workId],
  );

  const mergeTerm = useCallback((term: WorldTermRow): void => {
    setTerms((ts) => {
      const others = ts.filter((t) => t.id !== term.id);
      return [...others, term].sort((a, b) => a.term.localeCompare(b.term, "ja"));
    });
  }, []);

  // 既存の用語は入力が止まって 1.5 秒後に自動保存する(新規作成中は手動保存のまま)
  const termAutosave = useAutosave<TermForm | null>({
    value: termForm,
    enabled: termForm !== null && termForm.id !== null && termForm.term.trim() !== "",
    itemId: termForm?.id ?? null,
    save: async (state, { keepalive }) => {
      if (!state?.id) return;
      mergeTerm(await persistTerm(state, keepalive));
    },
  });

  const saveTerm = async (): Promise<void> => {
    if (!termForm) return;
    if (termForm.term.trim() === "") {
      setError("用語を入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await persistTerm(termForm);
      mergeTerm(saved);
      if (termForm.id) {
        // 既存の用語は「保存しました」を見せるため開いたままにする
        const next: TermForm = {
          id: saved.id,
          term: saved.term,
          reading: saved.reading,
          category: saved.category,
          description: saved.description,
          notes: saved.notes,
        };
        termAutosave.markSaved(next);
        setTermForm(next);
      } else {
        // 新規作成は従来どおり閉じる
        termAutosave.markSaved();
        setTermForm(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeTerm = async (t: WorldTermRow): Promise<void> => {
    if (!(await askConfirm(`用語「${t.term}」を削除しますか?`, "削除する"))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/world/terms/${t.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setTerms((ts) => ts.filter((x) => x.id !== t.id));
      if (termForm?.id === t.id) setTermForm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** 既存の保存処理。自動保存と手動保存の両方から使う(年表) */
  const persistPoint = useCallback(
    async (state: PointForm, keepalive = false): Promise<TimelinePointRow> => {
      const res = await fetch(
        state.id ? `/api/world/timeline/${state.id}` : `/api/works/${workId}/world/timeline`,
        {
          method: state.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(pointPayload(state)),
          keepalive,
        },
      );
      const data = (await res.json()) as { point?: TimelinePointRow; error?: string };
      if (!res.ok || !data.point) throw new Error(data.error ?? "保存に失敗しました");
      return data.point;
    },
    [workId],
  );

  const mergePoint = useCallback((point: TimelinePointRow): void => {
    setTimeline((ps) => {
      const others = ps.filter((p) => p.id !== point.id);
      return [...others, point].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    });
  }, []);

  // 既存の年表項目は入力が止まって 1.5 秒後に自動保存する(新規作成中は手動保存のまま)
  const pointAutosave = useAutosave<PointForm | null>({
    value: pointForm,
    enabled: pointForm !== null && pointForm.id !== null && pointForm.title.trim() !== "",
    itemId: pointForm?.id ?? null,
    save: async (state, { keepalive }) => {
      if (!state?.id) return;
      mergePoint(await persistPoint(state, keepalive));
    },
  });

  const savePoint = async (): Promise<void> => {
    if (!pointForm) return;
    if (pointForm.title.trim() === "") {
      setError("タイトルを入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await persistPoint(pointForm);
      mergePoint(saved);
      if (pointForm.id) {
        // 既存の年表項目は「保存しました」を見せるため開いたままにする
        const next: PointForm = {
          id: saved.id,
          title: saved.title,
          dateLabel: saved.dateLabel,
          description: saved.description,
        };
        pointAutosave.markSaved(next);
        setPointForm(next);
      } else {
        // 新規作成は従来どおり閉じる
        pointAutosave.markSaved();
        setPointForm(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removePoint = async (p: TimelinePointRow): Promise<void> => {
    if (!(await askConfirm(`「${p.title}」を削除しますか?`, "削除する"))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/world/timeline/${p.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setTimeline((ps) => ps.filter((x) => x.id !== p.id));
      if (pointForm?.id === p.id) setPointForm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <section>
        <div className="flex items-center gap-2 border-b border-neutral-800 pb-2">
          <button
            type="button"
            onClick={() => {
              setTab("terms");
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs transition-colors ${
              tab === "terms"
                ? "bg-emerald-600 font-medium text-white"
                : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            }`}
          >
            用語・設定
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("timeline");
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs transition-colors ${
              tab === "timeline"
                ? "bg-emerald-600 font-medium text-white"
                : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            }`}
          >
            年表
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              if (tab === "terms") setTermForm(EMPTY_TERM);
              else setPointForm(EMPTY_POINT);
            }}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            + 追加
          </button>
        </div>

        {tab === "terms" ? (
          <>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="用語・読み・カテゴリ・説明で検索"
              className={`${inputClass} mt-3`}
            />
            <ul className="mt-3 space-y-2">
              {filteredTerms.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setTermForm({
                        id: t.id,
                        term: t.term,
                        reading: t.reading,
                        category: t.category,
                        description: t.description,
                        notes: t.notes,
                      });
                      setError(null);
                    }}
                    className="w-full border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-left transition-colors hover:border-emerald-700 hover:bg-neutral-800/70"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{t.term}</span>
                      {t.reading && (
                        <span className="text-[11px] text-neutral-500">{t.reading}</span>
                      )}
                      {t.category && (
                        <span className="ml-auto bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                          {t.category}
                        </span>
                      )}
                    </div>
                    {t.description && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-neutral-500">
                        {t.description}
                      </p>
                    )}
                  </button>
                  <div className="mt-1 flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTermForm({
                          id: t.id,
                          term: t.term,
                          reading: t.reading,
                          category: t.category,
                          description: t.description,
                          notes: t.notes,
                        });
                        setError(null);
                      }}
                      className="px-2 py-0.5 text-[10px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeTerm(t)}
                      className="px-2 py-0.5 text-[10px] text-red-400 transition-colors hover:bg-red-950/40"
                    >
                      削除
                    </button>
                  </div>
                </li>
              ))}
              {filteredTerms.length === 0 && (
                <li className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-10 text-center text-xs text-neutral-500">
                  {terms.length === 0
                    ? "用語がまだ登録されていません。"
                    : "検索に一致する用語がありません。"}
                </li>
              )}
            </ul>
          </>
        ) : (
          <ul className="mt-3 space-y-2">
            {timeline.map((p, i) => (
              <li key={p.id} className="relative pl-5">
                <span className="absolute left-0 top-3 flex h-5 w-5 items-center justify-center bg-neutral-800 text-[9px] text-neutral-400">
                  {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPointForm({
                      id: p.id,
                      title: p.title,
                      dateLabel: p.dateLabel,
                      description: p.description,
                    });
                    setError(null);
                  }}
                  className="w-full border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-left transition-colors hover:border-emerald-700 hover:bg-neutral-800/70"
                >
                  <div className="flex items-center gap-2">
                    {p.dateLabel && (
                      <span className="bg-neutral-800 px-1.5 py-0.5 text-[9px] text-emerald-300">
                        {p.dateLabel}
                      </span>
                    )}
                    <span className="text-sm font-semibold">{p.title}</span>
                  </div>
                  {p.description && (
                    <p className="mt-1 line-clamp-3 text-[11px] text-neutral-500">
                      {p.description}
                    </p>
                  )}
                </button>
                <div className="mt-1 flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPointForm({
                        id: p.id,
                        title: p.title,
                        dateLabel: p.dateLabel,
                        description: p.description,
                      });
                      setError(null);
                    }}
                    className="px-2 py-0.5 text-[10px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    onClick={() => void removePoint(p)}
                    className="px-2 py-0.5 text-[10px] text-red-400 transition-colors hover:bg-red-950/40"
                  >
                    削除
                  </button>
                </div>
              </li>
            ))}
            {timeline.length === 0 && (
              <li className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-10 text-center text-xs text-neutral-500">
                年表がまだありません。
              </li>
            )}
          </ul>
        )}
      </section>

      {tab === "terms" && termForm && (
        <section className="h-fit border border-neutral-700 bg-neutral-900 p-4 shadow-lg shadow-black/30">
          <h3 className="text-xs font-semibold text-neutral-300">
            {termForm.id ? "用語を編集" : "用語を追加"}
          </h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <label className="block space-y-0.5">
              <span className="text-neutral-500">用語 *</span>
              <input
                value={termForm.term}
                onChange={(e) => patchTerm({ term: e.target.value })}
                className={inputClass}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-neutral-500">読み</span>
                <input
                  value={termForm.reading}
                  onChange={(e) => patchTerm({ reading: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-neutral-500">カテゴリ</span>
                <input
                  value={termForm.category}
                  onChange={(e) => patchTerm({ category: e.target.value })}
                  placeholder="地名 / 魔法 / 組織 など"
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">説明</span>
              <textarea
                value={termForm.description}
                onChange={(e) => patchTerm({ description: e.target.value })}
                rows={4}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">メモ</span>
              <textarea
                value={termForm.notes}
                onChange={(e) => patchTerm({ notes: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
          </div>
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
          <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <p className="mr-auto text-[10px] text-neutral-500" aria-live="polite">
              {termAutosave.label}
            </p>
            <button
              type="button"
              onClick={() => setTermForm(null)}
              className="px-3 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void saveTerm()}
              disabled={busy}
              className="bg-emerald-600 px-4 py-1.5 font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
            >
              {busy ? "保存中…" : "保存"}
            </button>
          </div>
        </section>
      )}

      {tab === "timeline" && pointForm && (
        <section className="h-fit border border-neutral-700 bg-neutral-900 p-4 shadow-lg shadow-black/30">
          <h3 className="text-xs font-semibold text-neutral-300">
            {pointForm.id ? "年表を編集" : "年表を追加"}
          </h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <label className="block space-y-0.5">
              <span className="text-neutral-500">タイトル *</span>
              <input
                value={pointForm.title}
                onChange={(e) => patchPoint({ title: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">時期・日付</span>
              <input
                value={pointForm.dateLabel}
                onChange={(e) => patchPoint({ dateLabel: e.target.value })}
                placeholder="例: 王国暦 1024年 / 三年前"
                className={inputClass}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">説明</span>
              <textarea
                value={pointForm.description}
                onChange={(e) => patchPoint({ description: e.target.value })}
                rows={6}
                className={`${inputClass} resize-none`}
              />
            </label>
          </div>
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
          <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <p className="mr-auto text-[10px] text-neutral-500" aria-live="polite">
              {pointAutosave.label}
            </p>
            <button
              type="button"
              onClick={() => setPointForm(null)}
              className="px-3 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void savePoint()}
              disabled={busy}
              className="bg-emerald-600 px-4 py-1.5 font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
            >
              {busy ? "保存中…" : "保存"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
