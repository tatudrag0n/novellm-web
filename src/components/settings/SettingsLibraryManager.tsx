"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DistributionCounts, DistributionPlan } from "@/lib/ai/distribute";
import type { ProviderRecord } from "@/lib/byok/types";
import { callAiEndpoint } from "@/lib/ai/client-executor";
import { useAutosave } from "@/lib/hooks/use-autosave";
import type { SettingDocumentRow } from "@/lib/settings/types";

interface FormState {
  id: string | null;
  title: string;
  body: string;
  sourceName: string;
}

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

function toForm(d: SettingDocumentRow): FormState {
  return { id: d.id, title: d.title, body: d.body, sourceName: d.sourceName };
}

function charCount(text: string): number {
  return text.replace(/\s/g, "").length;
}

function keyOf(value: string): string {
  return value.trim().toLowerCase();
}

/** 分割解析の結果を重複なく統合する */
function mergePlan(target: DistributionPlan, add: DistributionPlan): void {
  const seenCharacters = new Set(target.characters.map((c) => keyOf(c.name)));
  for (const c of add.characters) {
    const k = keyOf(c.name);
    if (seenCharacters.has(k)) continue;
    seenCharacters.add(k);
    target.characters.push(c);
  }
  const seenTerms = new Set(target.worldTerms.map((t) => keyOf(t.term)));
  for (const t of add.worldTerms) {
    const k = keyOf(t.term);
    if (seenTerms.has(k)) continue;
    seenTerms.add(k);
    target.worldTerms.push(t);
  }
  const seenTimeline = new Set(target.timeline.map((t) => keyOf(t.title)));
  for (const t of add.timeline) {
    const k = keyOf(t.title);
    if (seenTimeline.has(k)) continue;
    seenTimeline.add(k);
    target.timeline.push(t);
  }
  const seenExpressions = new Set(target.expressions.map((e) => keyOf(e.text)));
  for (const e of add.expressions) {
    const k = keyOf(e.text);
    if (seenExpressions.has(k)) continue;
    seenExpressions.add(k);
    target.expressions.push(e);
  }
}

export function SettingsLibraryManager({
  workId,
  initialDocuments,
}: {
  workId: string;
  initialDocuments: SettingDocumentRow[];
}) {
  const [documents, setDocuments] = useState<SettingDocumentRow[]>(initialDocuments);
  const [form, setForm] = useState<FormState | null>(
    initialDocuments[0] ? toForm(initialDocuments[0]) : null,
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [providerId, setProviderId] = useState("");
  const [aiMode, setAiMode] = useState<"operator" | "byok">("operator");
  const [aiRemaining, setAiRemaining] = useState<number | null>(null);
  const [plan, setPlan] = useState<DistributionPlan | null>(null);
  const [planMeta, setPlanMeta] = useState<{
    provider: string;
    model: string;
    chunks: number;
  } | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [applied, setApplied] = useState<DistributionCounts | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void (async () => {
      const [res, settingsRes] = await Promise.all([
        fetch("/api/byok/providers?kind=text", { cache: "no-store" }),
        fetch("/api/ai/settings", { cache: "no-store" }),
      ]);
      if (res.ok) {
        const data = (await res.json()) as { providers: ProviderRecord[] };
        setProviders(data.providers);
        if (data.providers[0]) setProviderId((id) => id || data.providers[0].id);
      }
      if (settingsRes.ok) {
        const settings = (await settingsRes.json()) as {
          mode: "operator" | "byok";
          usage: { textTokens: number };
          limits: { textTokensPerMonth: number };
        };
        setAiMode(settings.mode);
        setAiRemaining(
          Math.max(0, settings.limits.textTokensPerMonth - settings.usage.textTokens),
        );
      }
    })();
  }, []);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === "") return documents;
    return documents.filter(
      (d) => d.title.toLowerCase().includes(q) || d.body.toLowerCase().includes(q),
    );
  }, [documents, query]);

  const select = (d: SettingDocumentRow): void => {
    setForm(toForm(d));
    setError(null);
    setPlan(null);
    setPlanMeta(null);
    setApplied(null);
  };

  const newDocument = (): void => {
    setForm({ id: null, title: "", body: "", sourceName: "" });
    setError(null);
    setPlan(null);
    setPlanMeta(null);
    setApplied(null);
  };

  const loadFile = async (file: File): Promise<void> => {
    const text = await file.text();
    setForm({
      id: null,
      title: file.name.replace(/\.[^.]+$/, ""),
      body: text,
      sourceName: file.name,
    });
    setError(null);
    setPlan(null);
    setPlanMeta(null);
    setApplied(null);
  };

  /** 既存の保存処理。自動保存と手動保存で同じものを使う */
  const persist = useCallback(
    async (state: FormState, keepalive = false): Promise<SettingDocumentRow> => {
      const res = await fetch(
        state.id ? `/api/settings-docs/${state.id}` : `/api/works/${workId}/settings-docs`,
        {
          method: state.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: state.title.trim(),
            body: state.body,
            sourceName: state.sourceName,
          }),
          keepalive,
        },
      );
      const data = (await res.json()) as { document?: SettingDocumentRow; error?: string };
      if (!res.ok || !data.document) throw new Error(data.error ?? "保存に失敗しました");
      return data.document;
    },
    [workId],
  );

  const mergeDocument = useCallback((saved: SettingDocumentRow): void => {
    setDocuments((ds) => {
      const others = ds.filter((d) => d.id !== saved.id);
      return [saved, ...others];
    });
  }, []);

  // 既存の資料は入力が止まって 1.5 秒後に自動保存する(新規作成中は手動保存のまま)
  const autosave = useAutosave<FormState | null>({
    value: form,
    enabled: form !== null && form.id !== null && form.title.trim() !== "",
    itemId: form?.id ?? null,
    save: async (state, { keepalive }) => {
      if (!state?.id) return;
      mergeDocument(await persist(state, keepalive));
    },
  });

  const save = async (): Promise<SettingDocumentRow | null> => {
    if (!form) return null;
    if (form.title.trim() === "") {
      setError("タイトルを入力してください");
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await persist(form);
      mergeDocument(saved);
      const next = toForm(saved);
      autosave.markSaved(next);
      setForm(next);
      return saved;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!form?.id) {
      setForm(null);
      return;
    }
    if (!(await askConfirm(`「${form.title}」を削除しますか?`, "削除する"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/settings-docs/${form.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      const remaining = documents.filter((d) => d.id !== form.id);
      setDocuments(remaining);
      setForm(remaining[0] ? toForm(remaining[0]) : null);
      setPlan(null);
      setApplied(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const requestWithTimeout = async (url: string, init: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    abortRef.current = controller;
    cancelledRef.current = false;
    const timer = setTimeout(() => controller.abort(), 150_000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
    }
  };

  const cancel = (): void => {
    cancelledRef.current = true;
    abortRef.current?.abort();
  };

  const distribute = async (): Promise<void> => {
    if (!form) return;
    let documentId = form.id;
    if (!documentId) {
      const saved = await save();
      if (!saved) return;
      documentId = saved.id;
    }
    setError(null);
    setPlan(null);
    setPlanMeta(null);
    setApplied(null);
    setStartedAt(Date.now());
    setElapsed(0);
    setProgress({ current: 1, total: 1 });

    // 1 回の呼び出しが長くなりすぎないよう分割して解析する
    const CHUNK = 3000;
    const merged: DistributionPlan = {
      characters: [],
      worldTerms: [],
      timeline: [],
      expressions: [],
    };
    let offset = 0;
    let chunkIndex = 0;
    let meta: { provider: string; model: string; chunks: number } | null = null;

    try {
      for (;;) {
        chunkIndex += 1;
        setProgress({ current: chunkIndex, total: Math.max(chunkIndex, 1) });
        const data = await callAiEndpoint("/api/ai/distribute", {
  workId,
  documentId,
  providerId: providerId || undefined,
  offset,
  chunkSize: CHUNK,
}) as {
          plan?: DistributionPlan;
          provider?: string;
          model?: string;
          hasMore?: boolean;
          nextOffset?: number;
          totalChars?: number;
          error?: string;
        };
        if (!data.plan) throw new Error(data.error ?? "振り分けに失敗しました");
        mergePlan(merged, data.plan);
        const total = Math.max(1, Math.ceil((data.totalChars ?? form.body.length) / CHUNK));
        setProgress({ current: chunkIndex, total });
        meta = { provider: data.provider ?? "", model: data.model ?? "", chunks: chunkIndex };
        if (!data.hasMore || data.nextOffset === undefined) break;
        offset = data.nextOffset;
      }
      setPlan(merged);
      setPlanMeta(meta);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setError(
          cancelledRef.current
            ? "中止しました"
            : "AI の応答がタイムアウトしました(150秒)",
        );
      } else {
        setError((e as Error).message);
      }
    } finally {
      setStartedAt(null);
      setElapsed(0);
      setProgress(null);
    }
  };

  const applyPlan = async (): Promise<void> => {
    if (!plan || !form?.id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/distribute/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, documentId: form.id, plan }),
      });
      const data = (await res.json()) as { counts?: DistributionCounts; error?: string };
      if (!res.ok || !data.counts) throw new Error(data.error ?? "保存に失敗しました");
      setApplied(data.counts);
      setPlan(null);
      setDocuments((ds) =>
        ds.map((d) =>
          d.id === form.id ? { ...d, distributedAt: new Date().toISOString() } : d,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const planTotal = plan
    ? plan.characters.length +
      plan.worldTerms.length +
      plan.timeline.length +
      plan.expressions.length
    : 0;

  return (
    <div
      className="grid gap-4 lg:grid-cols-[320px_1fr]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void loadFile(file);
      }}
    >
      <section>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">設定集</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            {documents.length} 件
          </span>
          <button
            type="button"
            onClick={newDocument}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            + 新規
          </button>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-2 w-full border border-dashed border-neutral-700 bg-neutral-900/40 px-3 py-2 text-left text-[11px] text-neutral-500 transition-colors hover:border-emerald-700 hover:text-neutral-300"
        >
          ここに .txt / .md をドロップ、またはクリックして選択
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,text/plain,text/markdown"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void loadFile(file);
            e.target.value = "";
          }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="タイトル・本文で検索"
          className={`${inputClass} mt-2`}
        />
        <ul className="mt-3 space-y-1.5">
          {filtered.map((d) => (
            <li key={d.id} className="space-y-1">
              <button
                type="button"
                onClick={() => select(d)}
                className={`w-full border px-3 py-2 text-left transition-colors ${
                  form?.id === d.id
                    ? "border-emerald-700 bg-emerald-950/30"
                    : "border-neutral-800 bg-neutral-900/60 hover:border-neutral-600 hover:bg-neutral-800/70"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 truncate text-xs font-semibold">{d.title}</span>
                  {d.distributedAt && (
                    <span className="ml-auto shrink-0 bg-emerald-950 px-1 py-0 text-[9px] text-emerald-400">
                      振り分け済
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-[10px] text-neutral-500">
                  {charCount(d.body).toLocaleString()} 字 ・{" "}
                  {new Date(d.updatedAt).toLocaleDateString("ja-JP")}
                </span>
              </button>
              <a
                href={`/works/${workId}?distributeDoc=${d.id}`}
                className="block border border-neutral-700 px-3 py-1 text-center text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
              >
                本文として振り分け
              </a>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="border border-dashed border-neutral-700 px-4 py-8 text-center text-[11px] text-neutral-500">
              {documents.length === 0
                ? "設定資料がまだありません。ファイルを投下するか新規作成してください。"
                : "検索に一致する資料がありません。"}
            </li>
          )}
        </ul>
      </section>

      <section className="min-w-0">
        {dragging && (
          <div className="mb-2 border border-emerald-600 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-300">
            ドロップして設定集に追加します
          </div>
        )}

        {!form ? (
          <div className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-16 text-center text-xs text-neutral-500">
            左の「+ 新規」か、テキストファイルをドロップしてください。
          </div>
        ) : (
          <div className="space-y-3">
            <div className="border border-neutral-800 bg-neutral-900/60 p-4">
              <label className="block text-[10px] text-neutral-500">
                タイトル
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="例: 主要人物設定 / 世界観メモ"
                  className={`${inputClass} mt-1`}
                />
              </label>
              {form.sourceName && (
                <p className="mt-1 text-[10px] text-neutral-500">取り込み元: {form.sourceName}</p>
              )}
              <label className="mt-3 block text-[10px] text-neutral-500">
                本文
                <textarea
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  rows={16}
                  placeholder="設定資料のテキストを貼り付け、またはファイルをドロップ"
                  className={`${inputClass} mt-1 resize-y leading-relaxed`}
                />
              </label>
              <div className="mt-1 flex items-center gap-2 text-[10px] text-neutral-500">
                <span>{charCount(form.body).toLocaleString()} 字</span>
                <p className="truncate text-neutral-500" aria-live="polite">
                  {autosave.label}
                </p>
                <span className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => void remove()}
                    disabled={busy}
                    className="px-2 py-1 text-red-400 transition-colors hover:bg-red-950/40 disabled:text-neutral-500"
                  >
                    削除
                  </button>
                  <button
                    type="button"
                    onClick={() => void save()}
                    disabled={busy}
                    className="bg-neutral-700 px-3 py-1 text-neutral-100 transition-colors hover:bg-neutral-800 disabled:bg-neutral-800 disabled:text-neutral-500"
                  >
                    {busy ? "保存中…" : "保存"}
                  </button>
                </span>
              </div>
            </div>

            <div className="border border-neutral-800 bg-neutral-900/60 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold">AI 自動振り分け</h3>
                <span className="text-[10px] text-neutral-500">
                  人物設定・世界観・年表・表現集へ自動で保存
                </span>
                {aiMode === "operator" ? (
                  <span className="ml-auto text-[10px] text-neutral-500">
                    運営 AI
                    {aiRemaining !== null && ` ・ 残り ${aiRemaining.toLocaleString()} トークン`}
                  </span>
                ) : providers.length > 0 ? (
                  <select
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    className="ml-auto border border-neutral-700 bg-neutral-800 px-2 py-1 text-[10px] text-neutral-200 outline-none focus:border-emerald-600"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} / {p.model}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void distribute()}
                  disabled={busy || startedAt !== null || form.body.trim() === ""}
                  className="bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
                >
                  {startedAt !== null
                    ? progress
                      ? `解析中… ${progress.current}/${progress.total}`
                      : "解析中…"
                    : "この資料を振り分ける"}
                </button>
                {startedAt !== null && (
                  <>
                    <span className="tabular-nums text-[10px] text-neutral-500">
                      {elapsed} 秒経過
                    </span>
                    <button
                      type="button"
                      onClick={cancel}
                      className="bg-neutral-800 px-2 py-2 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                    >
                      中止
                    </button>
                  </>
                )}
                {aiMode === "byok" && providers.length === 0 && (
                  <span className="text-[10px] text-amber-400">
                    AI設定でプロバイダーを登録してください
                  </span>
                )}
              </div>

              {planMeta && plan && (
                <p className="mt-2 text-[10px] text-neutral-500">
                  {planMeta.provider} / {planMeta.model}
                  {planMeta.chunks > 1 && `(${planMeta.chunks} 回に分けて解析)`}
                </p>
              )}

              {plan && (
                <div className="mt-3 border border-neutral-700 bg-neutral-950/60 p-3">
                  <p className="text-[11px] text-neutral-300">
                    保存する内容: 人物 {plan.characters.length} / 用語{" "}
                    {plan.worldTerms.length} / 年表 {plan.timeline.length} / 表現{" "}
                    {plan.expressions.length}(計 {planTotal} 件)
                  </p>
                  <div className="mt-2 grid gap-2 text-[10px] text-neutral-400 sm:grid-cols-2">
                    {plan.characters.length > 0 && (
                      <div>
                        <p className="font-semibold text-neutral-300">人物</p>
                        <p className="line-clamp-4">
                          {plan.characters.map((c) => c.name).join(" / ")}
                        </p>
                      </div>
                    )}
                    {plan.worldTerms.length > 0 && (
                      <div>
                        <p className="font-semibold text-neutral-300">用語</p>
                        <p className="line-clamp-4">
                          {plan.worldTerms.map((t) => t.term).join(" / ")}
                        </p>
                      </div>
                    )}
                    {plan.timeline.length > 0 && (
                      <div>
                        <p className="font-semibold text-neutral-300">年表</p>
                        <p className="line-clamp-4">
                          {plan.timeline.map((t) => t.title).join(" / ")}
                        </p>
                      </div>
                    )}
                    {plan.expressions.length > 0 && (
                      <div>
                        <p className="font-semibold text-neutral-300">表現</p>
                        <p className="line-clamp-4">
                          {plan.expressions.map((e) => e.text).join(" / ")}
                        </p>
                      </div>
                    )}
                  </div>
                  {planTotal === 0 && (
                    <p className="mt-1 text-[10px] text-amber-400">
                      振り分けできる内容が見つかりませんでした。
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void applyPlan()}
                      disabled={busy || planTotal === 0}
                      className="bg-emerald-600 px-3 py-2 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
                    >
                      {busy ? "保存中…" : "この内容で保存"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlan(null);
                        setPlanMeta(null);
                      }}
                      className="px-3 py-2 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
                    >
                      破棄
                    </button>
                  </div>
                </div>
              )}

              {applied && (
                <div className="mt-3 border border-emerald-800 bg-emerald-950/20 p-3 text-[11px] text-emerald-300">
                  保存しました: 人物 {applied.characters} / 用語 {applied.worldTerms} / 年表{" "}
                  {applied.timeline} / 表現 {applied.expressions}
                  {applied.skipped > 0 && `(重複 ${applied.skipped} 件をスキップ)`}
                  <span className="mt-1 block text-[10px] text-emerald-400">
                    人物設定・世界観・表現集のタブから確認できます。
                  </span>
                </div>
              )}
            </div>

            {error && (
              <p className="border border-red-900/40 bg-red-950/20 px-3 py-2 text-[11px] text-red-400">
                {error}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
