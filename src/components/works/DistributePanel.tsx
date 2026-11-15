"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { callAiEndpoint } from "@/lib/ai/client-executor";
import { splitText, type SplitMode, type SplitSegment } from "@/lib/works/distribute-rule";
import type { UnitRow, WorkRow } from "@/lib/works/types";

type UnitKindOption = "episode" | "chapter" | "scene";

interface CreatedUnit {
  id: string;
  title: string;
}

export interface DistributePanelProps {
  work: WorkRow;
  units: UnitRow[];
  /** 話を作成し終えたときに呼ばれる(WorkEditor 側で一覧を更新する) */
  onCreated?: (created: CreatedUnit[]) => void;
  /** パネルを閉じる */
  onClose?: () => void;
}

const MAX_CHARS_OPTIONS = [2000, 4000, 6000, 10000, 20000];

const KIND_LABEL: Record<UnitKindOption, string> = {
  episode: "話",
  chapter: "章",
  scene: "シーン",
};

/** 1 フレーム分だけ処理を手放して UI を固めない */
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    window.setTimeout(resolve, 0);
  });
}

function charCountOf(text: string): number {
  return Array.from(text).length;
}

/** 平文を tiptap(ProseMirror)の doc JSON に変換する。1 行 = 1 段落 */
export function bodyToDocJson(body: string): string {
  const lines = body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const content = lines.map((line) => ({
    type: "paragraph",
    content: [{ type: "text", text: line }],
  }));
  return JSON.stringify({ type: "doc", content });
}

export function DistributePanel({
  work,
  units,
  onCreated,
  onClose,
}: DistributePanelProps) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<SplitMode>("heading");
  const [maxChars, setMaxChars] = useState(6000);
  const [detectHeadings, setDetectHeadings] = useState(true);
  const [kind, setKind] = useState<UnitKindOption>("episode");
  const [parentId, setParentId] = useState<string>("");

  const [segments, setSegments] = useState<SplitSegment[] | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const parentCandidates = useMemo(
    () => units.filter((unit) => unit.kind === "volume" || unit.kind === "chapter"),
    [units],
  );

  const included = useMemo(
    () => (segments ?? []).filter((_, index) => !excluded.has(index)),
    [segments, excluded],
  );

  const totalChars = useMemo(
    () => included.reduce((sum, segment) => sum + charCountOf(segment.body), 0),
    [included],
  );

  const runRuleSplit = useCallback(
    async (source: string): Promise<void> => {
      const trimmed = source.trim();
      if (trimmed === "") {
        setError("本文を貼り付けるか、テキストファイルを選択してください");
        return;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await yieldToUi();
        const result = splitText(source, {
          mode,
          maxCharsPerUnit: maxChars,
          detectHeadings,
        });
        await yieldToUi();
        setSegments(result);
        setExcluded(new Set());
        setNotice(
          result.length === 0
            ? "分割できる本文が見つかりませんでした"
            : `${result.length} 件に分割しました。不要な話はチェックを外してください。`,
        );
      } catch (e) {
        setError(`分割に失敗しました: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    },
    [mode, maxChars, detectHeadings],
  );

  const readFile = useCallback(
    async (file: File): Promise<void> => {
      if (file.size > 20 * 1024 * 1024) {
        setError("ファイルが大きすぎます(20MB まで)");
        return;
      }
      try {
        const content = await file.text();
        setText(content);
        setNotice(`「${file.name}」を読み込みました。内容を確認して分割してください。`);
        setError(null);
      } catch (e) {
        setError(`ファイルを読み込めませんでした: ${(e as Error).message}`);
      }
    },
    [],
  );

  const tryAiSplit = useCallback(async (): Promise<void> => {
    setError(null);
    setNotice(null);

    if (text.trim() === "") {
      setError("本文を貼り付けるか、テキストファイルを選択してください");
      return;
    }

    setBusy(true);
    try {
      // AI は「どこで区切るか」と「話の題」だけを決め、本文はサーバー側で切り出す。
      // クライアント実行が必要なプロバイダーでも callAiEndpoint が面倒を見る。
      const data = await callAiEndpoint<{
        sections?: SplitSegment[];
        provider?: string;
        model?: string;
        fallback?: boolean;
        error?: string;
      }>("/api/ai/split", { text, maxCharsPerUnit: maxChars });

      const sections = Array.isArray(data.sections) ? data.sections : [];
      if (sections.length === 0) {
        throw new Error(data.error ?? "AI が分割案を返しませんでした");
      }
      setSegments(sections);
      setExcluded(new Set());
      setNotice(
        data.fallback
          ? `AI の一部の区間はルール分割で補いました(${sections.length} 件)。不要な話はチェックを外してください。`
          : `AI が ${sections.length} 件に分割しました(${data.provider ?? "AI"})。不要な話はチェックを外してください。`,
      );
      setBusy(false);
    } catch (e) {
      setBusy(false);
      setNotice(`AI 分割を使えませんでした(${(e as Error).message})。ルール分割へ切り替えます。`);
      await runRuleSplit(text);
    }
  }, [maxChars, text, runRuleSplit]);

  const toggleIndex = (index: number): void => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const createUnits = useCallback(async (): Promise<void> => {
    if (included.length === 0) {
      setError("作成する話を 1 件以上選んでください");
      return;
    }
    setCreating(true);
    setError(null);
    setNotice(null);
    cancelRef.current = false;
    setProgress({ done: 0, total: included.length });
    const created: CreatedUnit[] = [];

    try {
      for (let index = 0; index < included.length; index++) {
        if (cancelRef.current) {
          setNotice(`キャンセルしました(${created.length} 件作成済み)`);
          break;
        }
        const segment = included[index];
        const fallbackTitle = `第${index + 1}話`;
        const res = await fetch(`/api/works/${work.id}/units`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind,
            title: (segment.title.trim() === "" ? fallbackTitle : segment.title).slice(0, 200),
            parentId: parentId === "" ? null : parentId,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          unit?: { id: string; title: string };
          error?: string;
        };
        if (!res.ok || !data.unit) {
          throw new Error(data.error ?? `${segment.title || fallbackTitle} の作成に失敗しました`);
        }
        const unit = data.unit;
        const docRes = await fetch(`/api/units/${unit.id}/doc`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ docJson: bodyToDocJson(segment.body), reason: "manual" }),
        });
        if (!docRes.ok) {
          const docData = (await docRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            docData.error ?? `${segment.title || fallbackTitle} の本文保存に失敗しました`,
          );
        }
        created.push({ id: unit.id, title: unit.title });
        setProgress({ done: index + 1, total: included.length });
        await yieldToUi();
      }
      if (created.length > 0) {
        setNotice(`${created.length} 件の${KIND_LABEL[kind]}を作成しました。`);
        onCreated?.(created);
      }
    } catch (e) {
      setError((e as Error).message);
      if (created.length > 0) {
        setNotice(`${created.length} 件作成済み(途中で失敗しました)`);
        onCreated?.(created);
      }
    } finally {
      setCreating(false);
    }
  }, [included, kind, parentId, work.id, onCreated]);

  const stop = (): void => {
    cancelRef.current = true;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col border border-neutral-800 bg-neutral-950">
        <div className="flex items-center gap-2 border-b border-neutral-800 px-4 py-2.5">
          <h2 className="text-sm font-semibold">本文の振り分け</h2>
          <span className="truncate text-[11px] text-neutral-500">{work.title}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void runRuleSplit(text);
              }}
              disabled={busy || creating}
              className="border border-emerald-700 bg-emerald-900/40 px-2.5 py-1 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/70 disabled:opacity-40"
            >
              ルール分割
            </button>
            <button
              type="button"
              onClick={() => {
                void tryAiSplit();
              }}
              disabled={busy || creating}
              className="border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 transition-colors hover:border-neutral-500 disabled:opacity-40"
            >
              AI分割
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 transition-colors hover:border-neutral-500 disabled:opacity-40"
            >
              閉じる
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <section className="space-y-2">
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <label className="space-y-0.5">
                <span className="block text-neutral-500">分割方式</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as SplitMode)}
                  disabled={busy || creating}
                  className="border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
                >
                  <option value="heading">見出しで分割</option>
                  <option value="blank">空行で分割</option>
                  <option value="chars">文字数で分割</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="block text-neutral-500">1話の最大文字数</span>
                <select
                  value={maxChars}
                  onChange={(e) => setMaxChars(Number(e.target.value))}
                  disabled={busy || creating}
                  className="border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
                >
                  {MAX_CHARS_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {value.toLocaleString("ja-JP")} 文字
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="block text-neutral-500">作成する種類</span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as UnitKindOption)}
                  disabled={creating}
                  className="border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
                >
                  <option value="episode">話</option>
                  <option value="chapter">章</option>
                  <option value="scene">シーン</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="block text-neutral-500">ぶら下げ先(任意)</span>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  disabled={creating}
                  className="max-w-40 border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
                >
                  <option value="">(ルート)</option>
                  {parentCandidates.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.title || "(無題)"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 pb-1 text-neutral-400">
                <input
                  type="checkbox"
                  checked={detectHeadings}
                  onChange={(e) => setDetectHeadings(e.target.checked)}
                  disabled={busy || creating}
                />
                見出しを検出
              </label>
              <label className="ml-auto cursor-pointer border border-neutral-700 px-2 py-1 text-neutral-300 transition-colors hover:border-neutral-500">
                取込
                <input
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void readFile(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={creating}
              placeholder={"ここに本文を貼り付けます。\n\n第1話 出会い\n本文…\n\n第2話 再会\n本文…"}
              className="h-40 w-full resize-y border border-neutral-800 bg-neutral-900 p-2.5 font-mono text-xs leading-relaxed outline-none focus:border-emerald-600"
            />
            <div className="flex items-center gap-2 text-[11px] text-neutral-500">
              <span>{charCountOf(text).toLocaleString("ja-JP")} 文字</span>
              {segments && (
                <span>
                  / プレビュー {segments.length} 件(選択 {included.length} 件・
                  {totalChars.toLocaleString("ja-JP")} 文字)
                </span>
              )}
            </div>
          </section>

          {error && (
            <p className="border border-red-900 bg-red-950/40 px-2.5 py-1.5 text-xs text-red-300">
              {error}
            </p>
          )}
          {notice && (
            <p className="border border-neutral-800 bg-neutral-900/60 px-2.5 py-1.5 text-xs text-neutral-300">
              {notice}
            </p>
          )}

          {segments && segments.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-neutral-300">分割プレビュー</h3>
                <button
                  type="button"
                  onClick={() => setExcluded(new Set())}
                  disabled={creating}
                  className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:border-neutral-500"
                >
                  すべて選択
                </button>
                <button
                  type="button"
                  onClick={() => setExcluded(new Set(segments.map((_, index) => index)))}
                  disabled={creating}
                  className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:border-neutral-500"
                >
                  すべて解除
                </button>
              </div>
              <ul className="space-y-1">
                {segments.map((segment, index) => {
                  const checked = !excluded.has(index);
                  return (
                    <li
                      key={`${index}-${segment.title}`}
                      className={
                        checked
                          ? "border border-neutral-800 bg-neutral-900/60 p-2"
                          : "border border-neutral-900 bg-neutral-950 p-2 opacity-50"
                      }
                    >
                      <label className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleIndex(index)}
                          disabled={creating}
                          className="mt-0.5"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className="font-semibold text-neutral-200">
                              {segment.title.trim() === "" ? `(無題 ${index + 1})` : segment.title}
                            </span>
                            <span className="text-[10px] text-neutral-500">
                              {charCountOf(segment.body).toLocaleString("ja-JP")} 文字
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-neutral-500">
                            {segment.body.trim() === ""
                              ? "(本文なし)"
                              : segment.body.trim().replace(/\s+/g, " ").slice(0, 80)}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <div className="border-t border-neutral-800 px-4 py-2.5">
          {creating && (
            <div className="mb-2 space-y-1">
              <div className="h-1 w-full bg-neutral-800">
                <div
                  className="h-1 bg-emerald-600 transition-[width]"
                  style={{
                    width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-neutral-400">
                作成中… {progress.done} / {progress.total}
              </p>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void createUnits();
              }}
              disabled={creating || busy || included.length === 0}
              className="border border-emerald-700 bg-emerald-900/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/70 disabled:opacity-40"
            >
              この内容で{KIND_LABEL[kind]}を作成({included.length})
            </button>
            {creating && (
              <button
                type="button"
                onClick={stop}
                className="border border-red-900 px-3 py-1.5 text-xs text-red-300 transition-colors hover:border-red-700"
              >
                キャンセル
              </button>
            )}
            <span className="ml-auto text-[11px] text-neutral-500">
              本文は各話の本文として保存されます。復元はできません。
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
