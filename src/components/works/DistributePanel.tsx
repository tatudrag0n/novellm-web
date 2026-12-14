"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { callAiEndpoint } from "@/lib/ai/client-executor";
import { kakuyomuZipToSegments } from "@/lib/kakuyomu/parse";
import type { KakuyomuAbout } from "@/lib/kakuyomu/types";
import { lengthTypeLabel, normalizeGenre } from "@/lib/works/tags";
import { readZipEntries } from "@/lib/kakuyomu/zip";
import type { SettingDocumentRow } from "@/lib/settings/types";
import { splitText, type SplitMode, type SplitSegment } from "@/lib/works/distribute-rule";
import type { UnitRow, WorkRow } from "@/lib/works/types";

type UnitKindOption = "episode" | "chapter" | "scene";

/** 分割結果 1 件。カクヨム取り込みでは話ごとの公開状態も持つ */
type PanelSegment = SplitSegment & {
  visibility?: "public" | "private";
  publishAt?: string | null;
  sourceStatus?: string | null;
};

interface CreatedUnit {
  id: string;
  title: string;
}

export interface DistributePanelProps {
  work: WorkRow;
  units: UnitRow[];
  /** 話を作成し終えたときに呼ばれる(WorkEditor 側で一覧を更新する) */
  onCreated?: (created: CreatedUnit[]) => void;
  /** カクヨム取り込みでカテゴリ・形式を作品へ反映したときに呼ばれる */
  onWorkUpdated?: (work: WorkRow) => void;
  /** パネルを閉じる */
  onClose?: () => void;
  /** 設定集から「本文として振り分け」で開いた場合の資料 ID(自動で読み込む) */
  initialDocumentId?: string;
}

const MAX_CHARS_OPTIONS = [2000, 4000, 6000, 10000, 20000];

/** カクヨムのバックアップ ZIP の上限(これ以上は読み込みが重いので断る) */
const MAX_ZIP_BYTES = 50 * 1024 * 1024;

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

/**
 * URL から distributeDoc クエリを取り除く。
 * 残したままだとパネルを開き直すたびに設定資料の本文で上書きされ、貼り付けた本文が失われる。
 * 再レンダリングを避けるため router ではなく replaceState を使う。
 */
function stripDistributeDocParam(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("distributeDoc")) return;
    url.searchParams.delete("distributeDoc");
    window.history.replaceState(null, "", url.toString());
  } catch {
    // URL が解釈できない環境では何もしない
  }
}

/** 平文を tiptap(ProseMirror)の doc JSON に変換する。1 行 = 1 段落 */export function bodyToDocJson(body: string): string {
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
  onWorkUpdated,
  onClose,
  initialDocumentId,
}: DistributePanelProps) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<SplitMode>("heading");
  const [maxChars, setMaxChars] = useState(6000);
  const [detectHeadings, setDetectHeadings] = useState(true);
  const [kind, setKind] = useState<UnitKindOption>("episode");
  const [parentId, setParentId] = useState<string>("");

  const [segments, setSegments] = useState<PanelSegment[] | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [kakuyomuAbout, setKakuyomuAbout] = useState<KakuyomuAbout | null>(null);
  const cancelRef = useRef(false);

  // 設定集(設定資料)から本文を取り込むための状態
  const [docs, setDocs] = useState<SettingDocumentRow[] | null>(null);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const autoLoadedRef = useRef(false);

  /** 設定資料の本文を振り分け用テキストへ流し込む */
  const applySettingsDoc = useCallback((list: SettingDocumentRow[], docId: string): void => {
    if (docId === "") {
      setError("読み込む設定資料を選んでください");
      return;
    }
    const doc = list.find((item) => item.id === docId);
    if (!doc) {
      setError("選択した設定資料が見つかりませんでした。一覧を開き直してください。");
      return;
    }
    const body = doc.body ?? "";
    if (body.trim() === "") {
      setError(`「${doc.title || "(無題)"}」には本文がありません。設定集で本文を入力してください。`);
      return;
    }
    setSelectedDocId(docId);
    setText(body);
    // 直前の分割結果が残っていると別の本文で話を作ってしまうため、プレビューは破棄する
    setSegments(null);
    setKakuyomuAbout(null);
    setExcluded(new Set());
    setError(null);
    setNotice(
      `設定資料「${doc.title || "(無題)"}」の本文を読み込みました(${charCountOf(body).toLocaleString("ja-JP")} 文字)。内容を確認して分割してください。`,
    );
  }, []);

  // 設定資料の一覧を取得する(一覧 API が本文も返すので、選択時にそのまま流し込める)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/works/${work.id}/settings-docs`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as {
          documents?: SettingDocumentRow[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "通信に失敗しました");
        }
        if (cancelled) return;
        const list = Array.isArray(data.documents) ? data.documents : [];
        setDocs(list);
        // 「設定集から本文として振り分け」で開かれた場合は、一覧取得後に自動で読み込む
        if (initialDocumentId !== undefined && initialDocumentId !== "" && !autoLoadedRef.current) {
          autoLoadedRef.current = true;
          applySettingsDoc(list, initialDocumentId);
          stripDistributeDocParam();
        }
      } catch (e) {
        if (cancelled) return;
        setDocs([]);
        setDocsError(`設定資料の一覧を取得できませんでした(${(e as Error).message})`);
      } finally {
        if (!cancelled) setDocsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [work.id, initialDocumentId, applySettingsDoc]);

  const docOptions = useMemo(
    () =>
      (docs ?? []).map((doc) => ({
        id: doc.id,
        title: doc.title,
        chars: charCountOf(doc.body ?? ""),
      })),
    [docs],
  );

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

  /**
   * カクヨムの公式バックアップ ZIP を取り込む。
   * 各話の題名と本文が ZIP に入っているので、分割処理はせず直接プレビューへ流し込む。
   */
  const importKakuyomuZip = useCallback(async (file: File): Promise<void> => {
    if (file.size > MAX_ZIP_BYTES) {
      setError("ファイルが大きすぎます(50MB まで)");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      // 展開で UI を固めないよう 1 フレームだけ手放す
      await yieldToUi();
      const entries = await readZipEntries(await file.arrayBuffer());
      await yieldToUi();
      const result = kakuyomuZipToSegments(entries);
      if (result.segments.length === 0) {
        setError(
          "カクヨムのバックアップZIPではありません(各話のファイル episode_0001.txt が見つかりませんでした)",
        );
        return;
      }
      setSegments(result.segments);
      setKakuyomuAbout(result.about);
      setExcluded(new Set());
      const aboutLabel = [result.about.title, result.about.authorName]
        .filter((value) => value !== "")
        .join(" / ");
      const metaLabel = [
        result.about.genre === "" ? "" : `カテゴリ: ${normalizeGenre(result.about.genre)}`,
        result.about.lengthType === null ? "" : `形式: ${lengthTypeLabel(result.about.lengthType)}`,
      ]
        .filter((value) => value !== "")
        .join(" / ");
      const publicCount = result.segments.filter(
        (segment) => segment.visibility === "public" && !segment.publishAt,
      ).length;
      const scheduledCount = result.segments.filter((segment) => segment.publishAt).length;
      const draftCount = result.segments.length - publicCount - scheduledCount;
      setNotice(
        `カクヨムのバックアップから ${result.segments.length} 話を読み込みました（公開済 ${publicCount} 話・予約公開 ${scheduledCount} 話・下書き ${draftCount} 話。下書きは非公開のまま取り込まれます）${
          aboutLabel === "" ? "" : `(作品: ${aboutLabel})`
        }${metaLabel === "" ? "" : `。${metaLabel} は話の作成時に作品へ反映されます`}。内容を確認して不要な話のチェックを外し、「この内容で話を作成」を押してください。カテゴリと長編/短編は公開設定でも変更できます。`,
      );
    } catch (e) {
      const message = (e as Error).message;
      setError(
        message.startsWith("ZIPの読み込みに失敗しました")
          ? `カクヨムのバックアップZIPではありません(${message})`
          : message,
      );
    } finally {
      setBusy(false);
    }
  }, []);

  /** ファイルのドロップ。ZIP はカクヨム取込、それ以外はテキストとして読む */
  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>): void => {
      const file = event.dataTransfer.files?.[0];
      // ファイル以外(選択したテキストなど)のドロップはブラウザ既定の動作に任せる
      if (!file) return;
      event.preventDefault();
      if (busy || creating) return;
      if (/\.zip$/i.test(file.name) || file.type === "application/zip") {
        void importKakuyomuZip(file);
        return;
      }
      void readFile(file);
    },
    [busy, creating, importKakuyomuZip, readFile],
  );

  /** 設定資料の本文を振り分け用テキストへ流し込む(現在の一覧から選ぶ) */
  const loadSettingsDoc = useCallback(
    (docId: string): void => {
      applySettingsDoc(docs ?? [], docId);
    },
    [applySettingsDoc, docs],
  );

  // 「設定集から本文として振り分け」で開かれた場合の自動読み込みは、
  // 一覧取得直後(上の useEffect 内)で行う。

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
        // カクヨム取り込みでは話ごとの公開状態を反映する
        // （下書きを非公開のままにし、作品公開時に一斉公開されないようにする）
        if (segment.visibility !== undefined) {
          const visRes = await fetch(`/api/units/${unit.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              visibility: segment.visibility,
              publishAt: segment.publishAt ?? null,
            }),
          });
          if (!visRes.ok) {
            const visData = (await visRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(
              visData.error ?? `${segment.title || fallbackTitle} の公開状態の反映に失敗しました`,
            );
          }
        }
        created.push({ id: unit.id, title: unit.title });
        setProgress({ done: index + 1, total: included.length });
        await yieldToUi();
      }
      if (created.length > 0) {
        let metaNote = "";
        if (kakuyomuAbout && (kakuyomuAbout.genre !== "" || kakuyomuAbout.lengthType !== null)) {
          try {
            const res = await fetch(`/api/works/${work.id}/publishing`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                visibility: work.visibility,
                ...(kakuyomuAbout.genre !== ""
                  ? { genre: normalizeGenre(kakuyomuAbout.genre) }
                  : {}),
                ...(kakuyomuAbout.lengthType !== null
                  ? { lengthType: kakuyomuAbout.lengthType }
                  : {}),
              }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              work?: WorkRow;
              error?: string;
            };
            if (!res.ok || !data.work) throw new Error(data.error ?? "反映に失敗しました");
            onWorkUpdated?.(data.work);
            metaNote = " カテゴリ・形式も作品へ反映しました。";
          } catch (e) {
            metaNote = ` ただしカテゴリ・形式の反映に失敗しました(${(e as Error).message})。公開設定で設定してください。`;
          }
        }
        setNotice(`${created.length} 件の${KIND_LABEL[kind]}を作成しました。${metaNote}`);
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
  }, [included, kind, parentId, work.id, work.visibility, kakuyomuAbout, onCreated, onWorkUpdated]);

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
              className="border border-emerald-700 bg-emerald-950 px-2.5 py-1 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-40"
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

        <div
          className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
          onDragOver={(e) => {
            // ファイルのドロップだけ受け付ける(テキストのドラッグ&ドロップは邪魔しない)
            if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
          }}
          onDrop={handleDrop}
        >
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
              <label className="cursor-pointer border border-emerald-800 bg-emerald-950/40 px-2 py-1 font-semibold text-emerald-300 transition-colors hover:border-emerald-500 hover:bg-emerald-950/70">
                カクヨムZIP
                <input
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  disabled={busy || creating}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void importKakuyomuZip(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 border border-neutral-800 bg-neutral-900/40 px-2 py-1.5 text-xs">
              <span className="text-neutral-500">設定集から読み込む</span>
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                disabled={busy || creating || docsLoading || docOptions.length === 0}
                className="max-w-64 border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600 disabled:opacity-40"
              >
                <option value="">
                  {docsLoading
                    ? "読み込み中…"
                    : docOptions.length === 0
                      ? "(設定資料なし)"
                      : "(設定資料を選択)"}
                </option>
                {docOptions.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title || "(無題)"}({doc.chars.toLocaleString("ja-JP")} 文字)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => loadSettingsDoc(selectedDocId)}
                disabled={busy || creating || docsLoading || selectedDocId === ""}
                className="border border-neutral-700 px-2 py-1 text-neutral-300 transition-colors hover:border-neutral-500 disabled:opacity-40"
              >
                読み込む
              </button>
              {docsError ? (
                <span className="text-[11px] text-red-400">{docsError}</span>
              ) : (
                !docsLoading &&
                docOptions.length === 0 && (
                  <span className="text-[11px] text-neutral-500">
                    この作品には設定資料がありません。設定集で本文を取り込んでください。
                  </span>
                )
              )}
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
                            {segment.sourceStatus ? (
                              <span
                                className={
                                  segment.visibility === "public" && !segment.publishAt
                                    ? "bg-emerald-950 px-1.5 py-0.5 text-[10px] text-emerald-300"
                                    : "bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400"
                                }
                              >
                                {segment.publishAt
                                  ? `予約公開 ${new Date(segment.publishAt).toLocaleString("ja-JP")}`
                                  : segment.sourceStatus}
                              </span>
                            ) : null}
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
              className="border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-40"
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
