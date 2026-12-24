"use client";

import { useState } from "react";
import type { WorkRow } from "@/lib/works/types";
import { WORK_GENRES, WORK_LENGTH_TYPES } from "@/lib/works/tags";

/**
 * 作品情報パネル（あらすじ・ジャンル・形式・タグ）。
 * エディタ専用化（2026-12-24）で公開機能は廃止し、作品は原稿としてのみ扱う。
 * 投稿先（カクヨム等）へ書き出す際の情報として使う。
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
  const [description, setDescription] = useState(work.description);
  const [genre, setGenre] = useState(work.genre);
  const [lengthType, setLengthType] = useState<"long" | "short">(work.lengthType ?? "long");
  const [tagsText, setTagsText] = useState(work.tags.join(", "));
  const [workStatus, setWorkStatus] = useState<"serializing" | "completed">(work.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/works/${work.id}/publishing`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visibility: "private",
          description,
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

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-neutral-700 bg-neutral-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-100">作品情報</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-xs text-neutral-400 hover:text-neutral-100"
          >
            閉じる
          </button>
        </div>

        <div className="mt-4 space-y-4">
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
              placeholder="あらすじ・紹介文（投稿先へ貼る用）"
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
              原稿の整理用です。投稿先のタグ設定にもそのまま使えます。
            </p>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex-1 bg-emerald-700 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存する"}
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
