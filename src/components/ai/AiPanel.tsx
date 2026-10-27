"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { findInDoc, replaceInDoc } from "@/lib/editor/search";
import type { AiFindingRow } from "@/lib/ai/store";
import type { ProviderRecord } from "@/lib/byok/types";

type Tab = "proofread" | "setting" | "generate";

const KIND_CLASSES: Record<string, string> = {
  誤字: "bg-red-950 text-red-300 border-red-800",
  誤用: "bg-amber-950 text-amber-300 border-amber-800",
  文法: "bg-sky-950 text-sky-300 border-sky-800",
  設定矛盾: "bg-violet-950 text-violet-300 border-violet-800",
  名称: "bg-amber-950 text-amber-300 border-amber-800",
  年齢: "bg-sky-950 text-sky-300 border-sky-800",
  外見: "bg-emerald-950 text-emerald-300 border-emerald-800",
  関係: "bg-rose-950 text-rose-300 border-rose-800",
};

export function AiPanel({
  editor,
  unitId,
  onClose,
}: {
  editor: Editor | null;
  unitId: string | null;
  onClose: () => void;
}) {
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [providerId, setProviderId] = useState<string>("");
  const [aiMode, setAiMode] = useState<"operator" | "byok">("operator");
  const [aiRemaining, setAiRemaining] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("proofread");
  const [findings, setFindings] = useState<AiFindingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genInstruction, setGenInstruction] = useState("");
  const [genResult, setGenResult] = useState<string | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  /** 150 秒で打ち切る。中止ボタンでも abort できる */
  const requestWithTimeout = async (url: string, init: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    abortRef.current = controller;
    cancelledRef.current = false;
    setStartedAt(Date.now());
    setElapsed(0);
    const timer = setTimeout(() => controller.abort(), 150_000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
      setStartedAt(null);
      setElapsed(0);
    }
  };

  const cancel = (): void => {
    cancelledRef.current = true;
    abortRef.current?.abort();
  };

  const abortMessage = (e: unknown): string => {
    if ((e as Error).name === "AbortError") {
      return cancelledRef.current
        ? "中止しました"
        : "AI の応答がタイムアウトしました(150秒)";
    }
    return (e as Error).message;
  };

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
    if (!unitId) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/ai/findings?unitId=${unitId}`, { cache: "no-store" });
      if (!res.ok || cancelled) return;
      const data = (await res.json()) as { findings: AiFindingRow[] };
      if (!cancelled) setFindings(data.findings);
    })();
    return () => {
      cancelled = true;
    };
  }, [unitId]);

  const refreshFindings = async (): Promise<void> => {
    if (!unitId) return;
    const res = await fetch(`/api/ai/findings?unitId=${unitId}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { findings: AiFindingRow[] };
    setFindings(data.findings);
  };

  const runProofread = async (scope: "unit" | "selection"): Promise<void> => {
    if (!unitId) return;
    let selectionText: string | undefined;
    if (scope === "selection") {
      if (!editor) return;
      const { from, to } = editor.state.selection;
      if (from === to) {
        setError("本文で範囲を選択してから実行してください");
        return;
      }
      selectionText = editor.state.doc.textBetween(from, to, "\n");
    }
    setLoading(true);
    setError(null);
    try {
      const res = await requestWithTimeout("/api/ai/proofread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId,
          scope,
          selectionText,
          providerId: providerId || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "校正に失敗しました");
      await refreshFindings();
    } catch (e) {
      setError(abortMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const runConsistencyCheck = async (): Promise<void> => {
    if (!unitId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await requestWithTimeout("/api/ai/consistency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId, providerId: providerId || undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "設定チェックに失敗しました");
      await refreshFindings();
    } catch (e) {
      setError(abortMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const resolve = async (finding: AiFindingRow, status: "accepted" | "rejected"): Promise<void> => {
    try {
      const res = await fetch(`/api/ai/findings/${finding.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "更新に失敗しました");
      }
      setFindings((fs) => fs.map((f) => (f.id === finding.id ? { ...f, status } : f)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const adopt = async (finding: AiFindingRow): Promise<void> => {
    if (!editor) return;
    if (finding.suggestion) {
      const hit = findInDoc(editor, finding.quoteText, 0);
      if (!hit) {
        setError("本文中に引用が見つかりません(編集済みの可能性があります)");
        return;
      }
      replaceInDoc(editor, hit, finding.suggestion);
    }
    await resolve(finding, "accepted");
  };

  const generate = async (): Promise<void> => {
    if (!unitId) return;
    if (genInstruction.trim() === "") {
      setError("指示を入力してください");
      return;
    }
    setGenLoading(true);
    setError(null);
    setGenResult(null);
    try {
      const res = await requestWithTimeout("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId,
          instruction: genInstruction.trim(),
          providerId: providerId || undefined,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) throw new Error(data.error ?? "生成に失敗しました");
      setGenResult(data.text);
    } catch (e) {
      setError(abortMessage(e));
    } finally {
      setGenLoading(false);
    }
  };

  const insertGenerated = (): void => {
    if (!editor || !genResult) return;
    editor.chain().focus().insertContent(genResult).run();
    setGenResult(null);
  };

  const visibleFindings = findings.filter((f) =>
    tab === "setting" ? f.mode === "setting" : f.mode === "proofread",
  );
  const pendingCount = visibleFindings.filter((f) => f.status === "pending").length;

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-neutral-800 bg-neutral-950">
      <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
        <span className="text-xs font-semibold">AI アシスタント</span>
        <button
          type="button"
          onClick={onClose}
          className="text-neutral-500 transition-colors hover:text-neutral-300"
        >
          ×
        </button>
      </div>

      <div className="border-b border-neutral-800 px-3 py-2">
        {aiMode === "operator" ? (
          <p className="text-[11px] text-neutral-500">
            運営 AI を使用中
            {aiRemaining !== null && `(残り ${aiRemaining.toLocaleString()} トークン)`}
          </p>
        ) : providers.length > 0 ? (
          <label className="block text-[10px] text-neutral-500">
            使用するプロバイダー
            <select
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
              className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 outline-none focus:border-emerald-600"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} / {p.model}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-[11px] text-neutral-500">
            AI プロバイダーが未設定です。{" "}
            <Link href="/settings/ai" className="text-emerald-400 hover:underline">
              AI設定
            </Link>{" "}
            で登録してください。
          </p>
        )}
      </div>

      <div className="flex border-b border-neutral-800">
        {(
          [
            ["proofread", "校正"],
            ["setting", "設定"],
            ["generate", "生成"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 px-2 py-2 text-xs transition-colors ${
              tab === id
                ? "border-b-2 border-emerald-500 font-semibold text-emerald-400"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p className="border-b border-red-900/40 bg-red-950/20 px-3 py-1.5 text-[11px] text-red-400">
          {error}
        </p>
      )}

      {(loading || genLoading) && (
        <div className="flex items-center gap-2 border-b border-neutral-800 bg-neutral-900/40 px-3 py-1.5 text-[10px] text-neutral-500">
          <span className="tabular-nums">{elapsed} 秒経過</span>
          <span className="text-neutral-600">AI の応答を待っています…</span>
          <button
            type="button"
            onClick={cancel}
            className="ml-auto rounded bg-neutral-800 px-2 py-0.5 text-neutral-300 transition-colors hover:bg-neutral-700"
          >
            中止
          </button>
        </div>
      )}

      {tab === "generate" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <label className="block text-[10px] text-neutral-500">
            生成の指示
            <textarea
              value={genInstruction}
              onChange={(e) => setGenInstruction(e.target.value)}
              placeholder="例: 主人公が雨の街を歩きながら、昔のことを思い出す場面を書いて"
              rows={4}
              className="mt-1 w-full resize-none rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-[11px] text-neutral-200 outline-none focus:border-emerald-600"
            />
          </label>
          <button
            type="button"
            onClick={() => void generate()}
            disabled={genLoading || !unitId || (aiMode === "byok" && providers.length === 0)}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
          >
            {genLoading ? "生成中…" : "生成"}
          </button>
          {genResult && (
            <div className="flex min-h-0 flex-1 flex-col rounded-md border border-neutral-700 bg-neutral-900 p-2">
              <p className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-neutral-200">
                {genResult}
              </p>
              <div className="mt-2 flex gap-1">
                <button
                  type="button"
                  onClick={insertGenerated}
                  className="flex-1 rounded bg-emerald-700 px-2 py-1 text-[10px] text-white transition-colors hover:bg-emerald-600"
                >
                  カーソル位置に挿入
                </button>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(genResult)}
                  className="rounded bg-neutral-800 px-2 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                >
                  コピー
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex gap-1.5 border-b border-neutral-800 px-3 py-2">
            {tab === "proofread" ? (
              <>
                <button
                  type="button"
                  onClick={() => void runProofread("unit")}
                  disabled={loading || !unitId || (aiMode === "byok" && providers.length === 0)}
                  className="flex-1 rounded-md bg-emerald-600 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
                >
                  {loading ? "校正中…" : "全体を校正"}
                </button>
                <button
                  type="button"
                  onClick={() => void runProofread("selection")}
                  disabled={loading || !unitId || (aiMode === "byok" && providers.length === 0)}
                  className="flex-1 rounded-md bg-neutral-800 px-2 py-1.5 text-[11px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
                >
                  選択範囲
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void runConsistencyCheck()}
                disabled={loading || !unitId || (aiMode === "byok" && providers.length === 0)}
                className="flex-1 rounded-md bg-emerald-600 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
              >
                {loading ? "照合中…" : "人物設定と照合"}
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <p className="px-1 pb-1 text-[10px] text-neutral-600">
              未対応の指摘: {pendingCount} 件
            </p>
            {visibleFindings.map((f) => (
              <div
                key={f.id}
                className="mb-1.5 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2 text-xs"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded border px-1 py-0 text-[9px] ${
                      KIND_CLASSES[f.kind] ?? "border-neutral-700 text-neutral-400"
                    }`}
                  >
                    {f.kind}
                  </span>
                  <span
                    className={`ml-auto text-[9px] ${
                      f.uncertainty <= 0.3
                        ? "text-emerald-500"
                        : f.uncertainty <= 0.6
                          ? "text-amber-500"
                          : "text-neutral-500"
                    }`}
                    title="不確実性"
                  >
                    不確実 {Math.round(f.uncertainty * 100)}%
                  </span>
                </div>
                <p className="mt-1 text-neutral-200">
                  <span className="bg-red-950/60">{f.quoteText}</span>
                  {f.suggestion && (
                    <>
                      <span className="mx-1 text-neutral-600">→</span>
                      <span className="bg-emerald-950/60">{f.suggestion}</span>
                    </>
                  )}
                </p>
                <p className="mt-0.5 text-[10px] text-neutral-500">{f.reason}</p>
                {f.status === "pending" ? (
                  <div className="mt-1.5 flex gap-1">
                    <button
                      type="button"
                      onClick={() => void adopt(f)}
                      className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] text-white transition-colors hover:bg-emerald-600"
                    >
                      採用
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolve(f, "rejected")}
                      className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400 transition-colors hover:bg-neutral-700"
                    >
                      却下
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-[10px] text-neutral-600">
                    {f.status === "accepted" ? "採用済み" : "却下済み"}
                  </p>
                )}
              </div>
            ))}
            {visibleFindings.length === 0 && (
              <p className="px-1 py-6 text-center text-[11px] text-neutral-600">
                指摘はまだありません。
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
