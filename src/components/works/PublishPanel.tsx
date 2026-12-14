"use client";

import { useState } from "react";
import type { WorkRow } from "@/lib/works/types";
import { WORK_GENRES, WORK_LENGTH_TYPES } from "@/lib/works/tags";

/**
 * 作品の公開設定パネル。公開すると誰でも読めるページが有効になり、
 * その時点の本文ハッシュと AI 生成度（来歴）の内訳が証明として固定される。
 */
export function PublishPanel({
  work,
  onClose,
  onSaved,
}: {
  work: WorkRow;
  onClose: () => void;
  onSaved: (work: WorkRow) => void;
}) {
  const [visibility, setVisibility] = useState<"private" | "public">(work.visibility);
  const [slug, setSlug] = useState(work.publicSlug ?? "");
  const [description, setDescription] = useState(work.description);
  const [showProvenance, setShowProvenance] = useState(work.showProvenance);
  const [genre, setGenre] = useState(work.genre);
  const [lengthType, setLengthType] = useState<"long" | "short">(work.lengthType ?? "long");
  const [tagsText, setTagsText] = useState(work.tags.join(", "));
  const [workStatus, setWorkStatus] = useState<"serializing" | "completed">(work.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const effectiveSlug = slug.trim().toLowerCase() || work.id;
  const publicPath = `/read/${effectiveSlug}`;

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/works/${work.id}/publishing`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visibility,
          slug,
          description,
          showProvenance,
          genre,
          lengthType,
          tags: tagsText
            .split(/[,、]/)
            .map((tag) => tag.trim())
            .filter(Boolean),
          status: workStatus,
        }),
      });
      const data = (await res.json()) as { work?: WorkRow; error?: string };
      if (!res.ok || !data.work) throw new Error(data.error ?? "保存に失敗しました");
      onSaved(data.work);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const copyUrl = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${publicPath}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-neutral-700 bg-neutral-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-100">作品の公開設定</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-xs text-neutral-400 hover:text-neutral-100"
          >
            閉じる
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <p className="border border-neutral-800 bg-neutral-800/50 px-3 py-2 text-[11px] leading-relaxed text-neutral-400">
            話ごとの公開/非公開は、作品の「解析・公開管理」ページで一話ずつ切り替えられます。
            初めて作品を公開するときは既存の話も公開になりますが、以後書く話は非公開が既定です。
            非公開の話は目次・本文・証明の対象から外れます。
          </p>

          <div>
            <span className="text-xs font-medium text-neutral-300">公開状態</span>
            <div className="mt-1.5 flex gap-2">
              {(
                [
                  { value: "private", label: "非公開（自分だけ）" },
                  { value: "public", label: "公開（誰でも読める）" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVisibility(opt.value)}
                  aria-pressed={visibility === opt.value}
                  className={`flex-1 border px-2 py-2 text-xs transition-colors ${
                    visibility === opt.value
                      ? "border-emerald-600 bg-emerald-950/50 text-emerald-300"
                      : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="publish-slug" className="text-xs font-medium text-neutral-300">
              公開URL
            </label>
            <div className="mt-1.5 flex items-center gap-1 text-xs text-neutral-400">
              <span className="shrink-0">/read/</span>
              <input
                id="publish-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder={work.id}
                className="min-w-0 flex-1 border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
              />
              {visibility === "public" && (
                <button
                  type="button"
                  onClick={() => void copyUrl()}
                  className="shrink-0 border border-neutral-700 px-2 py-1.5 text-[11px] text-neutral-300 hover:border-emerald-600 hover:text-emerald-300"
                >
                  {copied ? "コピー済み" : "URLをコピー"}
                </button>
              )}
            </div>
            <p className="mt-1 text-[10px] text-neutral-500">
              半角英小文字・数字・ハイフンで3〜60文字。空欄なら作品IDが使われます。
            </p>
          </div>

          <div>
            <label htmlFor="publish-desc" className="text-xs font-medium text-neutral-300">
              あらすじ・紹介文
            </label>
            <textarea
              id="publish-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="公開ページに表示される紹介文"
              className="mt-1.5 w-full border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="publish-genre" className="text-xs font-medium text-neutral-300">
                カテゴリ（ジャンル）
              </label>
              <select
                id="publish-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="mt-1.5 w-full border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
              >
                <option value="">未設定</option>
                {genre !== "" && !(WORK_GENRES as readonly string[]).includes(genre) && (
                  <option value={genre}>{genre}</option>
                )}
                {WORK_GENRES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="text-xs font-medium text-neutral-300">形式</span>
              <div className="mt-1.5 flex gap-2">
                {WORK_LENGTH_TYPES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLengthType(opt.value)}
                    aria-pressed={lengthType === opt.value}
                    className={`flex-1 border px-2 py-1.5 text-xs transition-colors ${
                      lengthType === opt.value
                        ? "border-emerald-600 bg-emerald-950/50 text-emerald-300"
                        : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-xs font-medium text-neutral-300">連載状態</span>
              <div className="mt-1.5 flex gap-2">
                {(
                  [
                    { value: "serializing", label: "連載中" },
                    { value: "completed", label: "完結" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setWorkStatus(opt.value)}
                    aria-pressed={workStatus === opt.value}
                    className={`flex-1 border px-2 py-1.5 text-xs transition-colors ${
                      workStatus === opt.value
                        ? "border-emerald-600 bg-emerald-950/50 text-emerald-300"
                        : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="publish-tags" className="text-xs font-medium text-neutral-300">
              タグ（カンマ区切り・最大10個）
            </label>
            <input
              id="publish-tags"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="例: 転生, 最強, ダンジョン"
              className="mt-1.5 w-full border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
            />
            <p className="mt-1 text-[10px] text-neutral-500">
              公開作品ページの検索・絞り込みに使われます。読者が作品を見つける手がかりです。
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-xs text-neutral-300">
            <input
              type="checkbox"
              checked={showProvenance}
              onChange={(e) => setShowProvenance(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              AI生成度（制作記録）を公開ページに表示する
              <span className="mt-0.5 block text-[10px] leading-relaxed text-neutral-500">
                公開した時点の本文ハッシュと来歴の内訳が「証明」として固定され、検証ページで誰でも確認できます。執筆を続けると証明は古くなります。再公開（この設定を保存し直す）で更新されます。
              </span>
            </span>
          </label>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex-1 bg-emerald-700 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
            >
              {saving ? "保存中…" : visibility === "public" ? "公開する（証明を更新）" : "保存する"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="border border-neutral-700 px-3 py-2 text-xs text-neutral-300 hover:border-neutral-500"
            >
              キャンセル
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
