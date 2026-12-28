"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useCallback, useMemo, useState } from "react";
import {
  EXPR_TYPES,
  EXPR_TYPE_LABEL,
  type ExpressionRow,
  type ExpressionType,
} from "@/lib/expressions/types";
import { useAutosave } from "@/lib/hooks/use-autosave";
import type { UnitRow } from "@/lib/works/types";

interface FormState {
  id: string | null;
  text: string;
  type: ExpressionType;
  intensity: number;
  emotionTags: string;
  sceneTags: string;
  usageConditions: string;
  avoidConditions: string;
  sourceMemo: string;
  isFixed: boolean;
}

const EMPTY_FORM: FormState = {
  id: null,
  text: "",
  type: "metaphor",
  intensity: 3,
  emotionTags: "",
  sceneTags: "",
  usageConditions: "",
  avoidConditions: "",
  sourceMemo: "",
  isFixed: false,
};

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

function toForm(e: ExpressionRow): FormState {
  return {
    id: e.id,
    text: e.text,
    type: e.type,
    intensity: e.intensity,
    emotionTags: e.emotionTags.join(", "),
    sceneTags: e.sceneTags.join(", "),
    usageConditions: e.usageConditions,
    avoidConditions: e.avoidConditions,
    sourceMemo: e.sourceMemo,
    isFixed: e.isFixed,
  };
}

function splitTags(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** 保存 API へ渡す形に整える */
function toPayload(state: FormState) {
  return {
    text: state.text.trim(),
    type: state.type,
    intensity: state.intensity,
    emotionTags: splitTags(state.emotionTags),
    sceneTags: splitTags(state.sceneTags),
    usageConditions: state.usageConditions,
    avoidConditions: state.avoidConditions,
    sourceMemo: state.sourceMemo,
    isFixed: state.isFixed,
  };
}

export function ExpressionsManager({
  workId,
  units,
  initialExpressions,
}: {
  workId: string;
  units: UnitRow[];
  initialExpressions: ExpressionRow[];
}) {
  const [expressions, setExpressions] = useState<ExpressionRow[]>(initialExpressions);
  const [form, setForm] = useState<FormState | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<ExpressionType | "">("");
  const [intensityMin, setIntensityMin] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usageFor, setUsageFor] = useState<string | null>(null);
  const [usageUnit, setUsageUnit] = useState(units[0]?.id ?? "");
  const [usageNote, setUsageNote] = useState("");

  const patch = (p: Partial<FormState>): void =>
    setForm((f) => (f ? { ...f, ...p } : f));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expressions.filter((e) => {
      if (typeFilter !== "" && e.type !== typeFilter) return false;
      if (e.intensity < intensityMin) return false;
      if (q === "") return true;
      return (
        e.text.toLowerCase().includes(q) ||
        e.sourceMemo.toLowerCase().includes(q) ||
        e.emotionTags.some((t) => t.toLowerCase().includes(q)) ||
        e.sceneTags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [expressions, query, typeFilter, intensityMin]);

  /** 既存の保存処理。自動保存と手動保存の両方から使う */
  const persist = useCallback(
    async (state: FormState, keepalive = false): Promise<ExpressionRow> => {
      const res = await fetch(
        state.id ? `/api/expressions/${state.id}` : `/api/works/${workId}/expressions`,
        {
          method: state.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toPayload(state)),
          keepalive,
        },
      );
      const data = (await res.json()) as { expression?: ExpressionRow; error?: string };
      if (!res.ok || !data.expression) throw new Error(data.error ?? "保存に失敗しました");
      return data.expression;
    },
    [workId],
  );

  const mergeExpression = useCallback((expression: ExpressionRow): void => {
    setExpressions((es) => {
      const others = es.filter((e) => e.id !== expression.id);
      return [expression, ...others];
    });
  }, []);

  // 既存の表現は入力が止まって 1.5 秒後に自動保存する(新規作成中は手動保存のまま)
  const autosave = useAutosave<FormState | null>({
    value: form,
    enabled: form !== null && form.id !== null && form.text.trim() !== "",
    itemId: form?.id ?? null,
    save: async (state, { keepalive }) => {
      if (!state?.id) return;
      mergeExpression(await persist(state, keepalive));
    },
  });

  const save = async (): Promise<void> => {
    if (!form) return;
    if (form.text.trim() === "") {
      setError("表現文を入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await persist(form);
      mergeExpression(saved);
      if (form.id) {
        // 既存の表現は「保存しました」を見せるため開いたままにする
        const next = toForm(saved);
        autosave.markSaved(next);
        setForm(next);
      } else {
        // 新規作成は従来どおり閉じる
        autosave.markSaved();
        setForm(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (e: ExpressionRow): Promise<void> => {
    if (!(await askConfirm("この表現を削除しますか?", "削除する"))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/expressions/${e.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setExpressions((es) => es.filter((x) => x.id !== e.id));
      if (form?.id === e.id) setForm(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const recordUsage = async (e: ExpressionRow): Promise<void> => {
    if (!usageUnit) {
      setError("使用した話を選択してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/expressions/${e.id}/usage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId: usageUnit, note: usageNote }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "記録に失敗しました");
      }
      setExpressions((es) =>
        es.map((x) => (x.id === e.id ? { ...x, usageCount: x.usageCount + 1 } : x)),
      );
      setUsageFor(null);
      setUsageNote("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">表現一覧</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            {filtered.length} / {expressions.length} 件
          </span>
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setError(null);
            }}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            + 表現を追加
          </button>
        </div>

        <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="表現・タグ・メモで検索"
            className={inputClass}
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as ExpressionType | "")}
            className={inputClass}
          >
            <option value="">すべての種類</option>
            {EXPR_TYPES.map((t) => (
              <option key={t} value={t}>
                {EXPR_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
          <select
            value={intensityMin}
            onChange={(e) => setIntensityMin(Number(e.target.value))}
            className={inputClass}
            title="強度の下限"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                強度 {n} 以上
              </option>
            ))}
          </select>
        </div>

        <ul className="mt-3 space-y-2">
          {filtered.map((e) => (
            <li key={e.id} className="border border-neutral-800 bg-neutral-900/60 p-4">
              <div className="flex items-center gap-2">
                <span className="bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                  {EXPR_TYPE_LABEL[e.type]}
                </span>
                <span className="text-[10px] text-amber-400" title="強度">
                  {"★".repeat(e.intensity)}
                  <span className="text-neutral-500">{"★".repeat(5 - e.intensity)}</span>
                </span>
                {e.isFixed && (
                  <span className="bg-emerald-950 px-1.5 py-0.5 text-[9px] text-emerald-300">
                    固定
                  </span>
                )}
                <span className="ml-auto text-[10px] text-neutral-500">
                  使用 {e.usageCount} 回
                </span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-neutral-200">{e.text}</p>
              {(e.emotionTags.length > 0 || e.sceneTags.length > 0) && (
                <p className="mt-1 flex flex-wrap gap-1">
                  {e.emotionTags.map((t) => (
                    <span
                      key={`e-${t}`}
                      className="bg-rose-950/50 px-1.5 py-0.5 text-[9px] text-rose-300"
                    >
                      {t}
                    </span>
                  ))}
                  {e.sceneTags.map((t) => (
                    <span
                      key={`s-${t}`}
                      className="bg-sky-950/50 px-1.5 py-0.5 text-[9px] text-sky-300"
                    >
                      {t}
                    </span>
                  ))}
                </p>
              )}
              {e.sourceMemo && (
                <p className="mt-1 text-[10px] text-neutral-500">出典メモ: {e.sourceMemo}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setForm(toForm(e));
                    setError(null);
                  }}
                  className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                >
                  編集
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUsageFor(usageFor === e.id ? null : e.id);
                    setUsageUnit(units[0]?.id ?? "");
                    setUsageNote("");
                  }}
                  className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                >
                  使用を記録
                </button>
                <button
                  type="button"
                  onClick={() => void remove(e)}
                  className="px-2 py-0.5 text-[10px] text-red-400 transition-colors hover:bg-red-950/40"
                >
                  削除
                </button>
              </div>
              {usageFor === e.id && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border border-neutral-800 bg-neutral-950/60 p-2">
                  <select
                    value={usageUnit}
                    onChange={(ev) => setUsageUnit(ev.target.value)}
                    className="border border-neutral-700 bg-neutral-800 px-2 py-1 text-[10px]"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.title || "(無題)"}
                      </option>
                    ))}
                  </select>
                  <input
                    value={usageNote}
                    onChange={(ev) => setUsageNote(ev.target.value)}
                    placeholder="メモ(任意)"
                    className="min-w-0 flex-1 border border-neutral-700 bg-neutral-800 px-2 py-1 text-[10px]"
                  />
                  <button
                    type="button"
                    onClick={() => void recordUsage(e)}
                    disabled={busy || units.length === 0}
                    className="bg-emerald-700 px-2 py-1 text-[10px] text-white transition-colors hover:bg-emerald-600 disabled:bg-neutral-800 disabled:text-neutral-500"
                  >
                    記録
                  </button>
                </div>
              )}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-10 text-center text-xs text-neutral-500">
              {expressions.length === 0
                ? "表現がまだ登録されていません。"
                : "条件に一致する表現がありません。"}
            </li>
          )}
        </ul>
      </section>

      {form && (
        <section className="h-fit border border-neutral-700 bg-neutral-900 p-4 shadow-lg shadow-black/30">
          <h3 className="text-xs font-semibold text-neutral-300">
            {form.id ? "表現を編集" : "表現を追加"}
          </h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <label className="block space-y-0.5">
              <span className="text-neutral-500">表現文 *</span>
              <textarea
                value={form.text}
                onChange={(e) => patch({ text: e.target.value })}
                rows={3}
                placeholder="例: 月明かりが、水面に溶けていく。"
                className={`${inputClass} resize-none`}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-neutral-500">種類</span>
                <select
                  value={form.type}
                  onChange={(e) => patch({ type: e.target.value as ExpressionType })}
                  className={inputClass}
                >
                  {EXPR_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {EXPR_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-0.5">
                <span className="text-neutral-500">強度(1–5)</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.intensity}
                  onChange={(e) =>
                    patch({ intensity: Math.min(5, Math.max(1, Number(e.target.value))) })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">感情タグ(カンマ区切り)</span>
              <input
                value={form.emotionTags}
                onChange={(e) => patch({ emotionTags: e.target.value })}
                placeholder="切なさ, 静寂"
                className={inputClass}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">情景タグ(カンマ区切り)</span>
              <input
                value={form.sceneTags}
                onChange={(e) => patch({ sceneTags: e.target.value })}
                placeholder="夜, 水辺"
                className={inputClass}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">使う条件</span>
              <textarea
                value={form.usageConditions}
                onChange={(e) => patch({ usageConditions: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">避ける条件</span>
              <textarea
                value={form.avoidConditions}
                onChange={(e) => patch({ avoidConditions: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">出典メモ</span>
              <input
                value={form.sourceMemo}
                onChange={(e) => patch({ sourceMemo: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="flex items-center gap-2 text-[11px] text-neutral-400">
              <input
                type="checkbox"
                checked={form.isFixed}
                onChange={(e) => patch({ isFixed: e.target.checked })}
              />
              固定(推奨表現として扱う)
            </label>
          </div>
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
          <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <p className="mr-auto text-[10px] text-neutral-500" aria-live="polite">
              {autosave.label}
            </p>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="px-3 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void save()}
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
