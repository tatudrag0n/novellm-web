"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type ImportMode = "new" | "overwrite";

interface Preview {
  ok: boolean;
  version: number | null;
  exportedAt: string | null;
  works: number;
  units: number;
  docs: number;
  revisions: number;
  titles: string[];
  problems: string[];
}

interface ImportResponse {
  imported?: number;
  failed?: string[];
  error?: string;
}

const MAX_BYTES = 10 * 1024 * 1024;

function count(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/** 復元前のプレビュー。壊れていても分かる範囲で件数を出す */
function previewBackup(json: unknown): Preview {
  const problems: string[] = [];
  if (typeof json !== "object" || json === null) {
    return {
      ok: false,
      version: null,
      exportedAt: null,
      works: 0,
      units: 0,
      docs: 0,
      revisions: 0,
      titles: [],
      problems: ["JSON オブジェクトではありません"],
    };
  }
  const root = json as { version?: unknown; exportedAt?: unknown; works?: unknown };
  const version = typeof root.version === "number" ? root.version : null;
  if (version === null) problems.push("version がありません");
  else if (version !== 1) problems.push(`未対応の version です(${String(version)} / 対応: 1)`);

  const works = Array.isArray(root.works) ? (root.works as unknown[]) : null;
  if (!works) problems.push("works が配列ではありません");

  let units = 0;
  let docs = 0;
  let revisions = 0;
  const titles: string[] = [];
  for (const entry of works ?? []) {
    const bundle = entry as { work?: { title?: unknown }; units?: unknown; docs?: unknown; revisions?: unknown };
    const title = typeof bundle?.work?.title === "string" ? bundle.work.title : "";
    titles.push(title === "" ? "(無題)" : title);
    units += count(bundle?.units);
    docs += count(bundle?.docs);
    revisions += count(bundle?.revisions);
  }
  if (works && works.length === 0) problems.push("作品が 1 件も含まれていません");

  return {
    ok: problems.length === 0,
    version,
    exportedAt: typeof root.exportedAt === "string" ? root.exportedAt : null,
    works: works?.length ?? 0,
    units,
    docs,
    revisions,
    titles,
    problems,
  };
}

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

export function SetupRestore() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [raw, setRaw] = useState<unknown>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mode, setMode] = useState<ImportMode>("new");
  const [confirmed, setConfirmed] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ imported: number; failed: string[] } | null>(null);

  const canRestore = useMemo(
    () => preview !== null && preview.ok && raw !== null && !busy && !result,
    [preview, raw, busy, result],
  );

  const readFile = async (file: File): Promise<void> => {
    setError(null);
    setResult(null);
    setConfirmed(false);
    if (file.size > MAX_BYTES) {
      setError("ファイルが大きすぎます(10MB まで)");
      return;
    }
    try {
      const text = await file.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        setFileName(file.name);
        setRaw(null);
        setPreview(null);
        setError("JSON として読み取れません");
        return;
      }
      setFileName(file.name);
      setRaw(json);
      setPreview(previewBackup(json));
    } catch (e) {
      setError(`ファイルを読み込めませんでした: ${(e as Error).message}`);
    }
  };

  const restore = async (): Promise<void> => {
    if (!raw) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/works/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, backup: raw }),
      });
      const data = (await res.json().catch(() => ({}))) as ImportResponse;
      if (!res.ok) throw new Error(data.error ?? "復元に失敗しました");
      setResult({ imported: data.imported ?? 0, failed: data.failed ?? [] });
      setShowConfirm(false);
    } catch (e) {
      setError((e as Error).message);
      setShowConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-2">
        <h1 className="text-sm font-semibold">バックアップから復元</h1>
        <Link
          href="/works"
          className="ml-auto border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
        >
          作品一覧へ
        </Link>
      </header>

      <p className="border border-neutral-800 bg-neutral-900/50 px-3 py-2 text-[11px] leading-relaxed text-neutral-400">
        書き出したバックアップ JSON(version 1)を選び、内容を確認してから復元します。
        復元した作品は新しい作品として追加されます(上書きモードでは、同じ作品 ID の作品の中身を置き換えます)。
      </p>

      <section className="border border-neutral-800 bg-neutral-900/50 p-4">
        <h2 className="text-sm font-semibold">1. ファイルを選択</h2>
        <label className="mt-3 block space-y-1 text-xs">
          <span className="block text-neutral-500">バックアップ JSON(10MB まで)</span>
          <input
            type="file"
            accept=".json,application/json"
            className={inputClass}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void readFile(file);
              e.target.value = "";
            }}
          />
        </label>
        {fileName && (
          <p className="mt-1 text-[11px] text-neutral-500">選択中: {fileName}</p>
        )}
      </section>

      {preview && (
        <section className="border border-neutral-800 bg-neutral-900/50 p-4">
          <h2 className="text-sm font-semibold">2. 内容の確認</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {[
              ["作品", preview.works],
              ["話", preview.units],
              ["本文", preview.docs],
              ["履歴", preview.revisions],
            ].map(([label, value]) => (
              <div key={String(label)} className="border border-neutral-800 bg-neutral-950 px-2 py-1.5">
                <dt className="text-[10px] text-neutral-500">{label}</dt>
                <dd className="text-sm font-semibold text-neutral-200">
                  {Number(value).toLocaleString("ja-JP")}
                </dd>
              </div>
            ))}
          </dl>
          {preview.exportedAt && (
            <p className="mt-2 text-[11px] text-neutral-500">
              書き出し日時: {new Date(preview.exportedAt).toLocaleString("ja-JP")}
            </p>
          )}
          {preview.titles.length > 0 && (
            <ul className="mt-2 space-y-1">
              {preview.titles.slice(0, 10).map((title, index) => (
                <li key={`${index}-${title}`} className="truncate text-[11px] text-neutral-400">
                  ・{title}
                </li>
              ))}
              {preview.titles.length > 10 && (
                <li className="text-[11px] text-neutral-500">
                  ほか {preview.titles.length - 10} 作品
                </li>
              )}
            </ul>
          )}
          {preview.problems.length > 0 && (
            <ul className="mt-2 space-y-0.5 border border-red-900 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
              {preview.problems.map((problem) => (
                <li key={problem}>・{problem}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {preview && (
        <section className="border border-neutral-800 bg-neutral-900/50 p-4">
          <h2 className="text-sm font-semibold">3. 復元モードを選択</h2>
          <div className="mt-3 space-y-2">
            <label
              className={
                mode === "new"
                  ? "flex cursor-pointer items-start gap-2 border border-emerald-700 bg-emerald-950/30 p-2.5 text-xs"
                  : "flex cursor-pointer items-start gap-2 border border-neutral-800 bg-neutral-950 p-2.5 text-xs"
              }
            >
              <input
                type="radio"
                name="restore-mode"
                checked={mode === "new"}
                onChange={() => {
                  setMode("new");
                  setConfirmed(false);
                }}
                className="mt-0.5"
              />
              <span>
                <span className="block font-semibold text-neutral-200">新規として追加</span>
                <span className="mt-0.5 block text-[11px] text-neutral-500">
                  既存の作品には触れず、バックアップの作品をすべて新しく作成します。
                </span>
              </span>
            </label>
            <label
              className={
                mode === "overwrite"
                  ? "flex cursor-pointer items-start gap-2 border border-red-900 bg-red-950/30 p-2.5 text-xs"
                  : "flex cursor-pointer items-start gap-2 border border-neutral-800 bg-neutral-950 p-2.5 text-xs"
              }
            >
              <input
                type="radio"
                name="restore-mode"
                checked={mode === "overwrite"}
                onChange={() => {
                  setMode("overwrite");
                  setConfirmed(false);
                }}
                className="mt-0.5"
              />
              <span>
                <span className="block font-semibold text-neutral-200">
                  上書き(既存作品を置き換え)
                </span>
                <span className="mt-0.5 block text-[11px] text-neutral-500">
                  バックアップと同じ作品 ID の作品がある場合、その中身(話・本文・履歴・設定)を
                  置き換えます。元に戻せません。
                </span>
              </span>
            </label>
          </div>
        </section>
      )}

      {error && (
        <p className="border border-red-900 bg-red-950/40 px-2.5 py-1.5 text-xs text-red-300">
          {error}
        </p>
      )}

      {result ? (
        <section className="border border-emerald-800 bg-emerald-950/30 p-4">
          <h2 className="text-sm font-semibold text-emerald-300">復元が完了しました</h2>
          <p className="mt-1 text-xs text-neutral-300">
            {result.imported} 作品を復元しました。
            {result.failed.length > 0 && ` ${result.failed.length} 件は失敗しました。`}
          </p>
          {result.failed.length > 0 && (
            <ul className="mt-2 space-y-0.5 border border-red-900 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
              {result.failed.map((message) => (
                <li key={message}>・{message}</li>
              ))}
            </ul>
          )}
          <Link
            href="/works"
            className="mt-3 inline-block border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white"
          >
            作品一覧へ
          </Link>
        </section>
      ) : (
        <section className="border border-neutral-800 bg-neutral-900/50 p-4">
          <h2 className="text-sm font-semibold">4. 実行</h2>
          <label className="mt-3 flex items-start gap-2 text-xs text-neutral-400">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {mode === "overwrite"
                ? "既存作品の中身が置き換わり元に戻せないことを理解しました"
                : "バックアップの内容を確認しました"}
            </span>
          </label>
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            disabled={!canRestore || !confirmed}
            className="mt-3 border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-40"
          >
            復元する
          </button>
        </section>
      )}

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-confirm-title"
            className="w-full max-w-md border border-neutral-800 bg-neutral-950 p-4"
          >
            <h2 id="restore-confirm-title" className="text-sm font-semibold">
              復元の最終確認
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">
              {mode === "overwrite"
                ? "上書きモードで復元します。同じ作品 ID の作品は中身が置き換わり、元に戻せません。"
                : "新規モードで復元します。作品が新しく追加されます。"}
              <br />
              対象: {preview?.works ?? 0} 作品 / {preview?.units ?? 0} 話
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void restore();
                }}
                disabled={busy}
                className={
                  mode === "overwrite"
                    ? "border border-red-800 bg-red-950/50 px-3 py-1.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-950 disabled:opacity-40"
                    : "border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-40"
                }
              >
                {busy ? "復元中…" : mode === "overwrite" ? "上書きで復元する" : "新規として復元する"}
              </button>
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                disabled={busy}
                className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-neutral-500 disabled:opacity-40"
              >
                やめる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
