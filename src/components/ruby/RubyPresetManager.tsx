"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useMemo, useState } from "react";
import {
  EMPH_STYLES,
  EMPH_STYLE_LABELS,
  RUBY_STYLES,
  RUBY_STYLE_HINTS,
  RUBY_STYLE_LABELS,
  createEmptyPreset,
  type AnnotatedSegment,
  type EmphStyle,
  type RubyPreset,
  type RubyStyle,
} from "@/lib/ruby/types";

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

const labelClass = "mb-1 block text-[11px] font-medium text-neutral-400";

const primaryButtonClass =
  "border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButtonClass =
  "border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-neutral-600 hover:text-neutral-100 disabled:cursor-not-allowed disabled:opacity-50";

const dangerButtonClass =
  "border border-red-900 bg-neutral-900 px-3 py-1.5 text-xs text-red-400 transition-colors hover:border-red-700 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50";

function parseEmphWords(value: string): string[] {
  return value
    .split(/[\s,、，\n]+/)
    .map((word) => word.trim())
    .filter((word) => word !== "");
}

function rubyStyleBadge(style: RubyStyle): string {
  return RUBY_STYLE_LABELS[style];
}

export function RubyPresetManager({
  workId,
  initialPresets,
}: {
  workId: string;
  initialPresets: RubyPreset[];
}) {
  const [presets, setPresets] = useState<RubyPreset[]>(initialPresets);
  const [selectedId, setSelectedId] = useState<string | null>(initialPresets[0]?.id ?? null);
  const [draft, setDraft] = useState<RubyPreset | null>(
    initialPresets[0] ? { ...initialPresets[0], rules: { ...initialPresets[0].rules } } : null,
  );
  const [emphWordsText, setEmphWordsText] = useState(initialPresets[0]?.rules.emphWords.join(" ") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState("今日、世界観の説明を聞いた。");
  const [preview, setPreview] = useState<AnnotatedSegment[] | null>(null);

  const isNew = draft !== null && draft.id === "";

  const sortedPresets = useMemo(() => {
    const scoped = (preset: RubyPreset): number => (preset.workId === null ? 0 : 1);
    return [...presets].sort((a, b) => {
      if (a.workId !== b.workId) return scoped(a) - scoped(b);
      return a.name.localeCompare(b.name, "ja");
    });
  }, [presets]);

  const selectPreset = (preset: RubyPreset): void => {
    setSelectedId(preset.id);
    setDraft({ ...preset, rules: { ...preset.rules } });
    setEmphWordsText(preset.rules.emphWords.join(" "));
    setPreview(null);
    setError(null);
    setNotice(null);
  };

  const startNew = (): void => {
    const base = createEmptyPreset(workId);
    setSelectedId(null);
    setDraft(base);
    setEmphWordsText("");
    setPreview(null);
    setError(null);
    setNotice(null);
  };

  const patchDraft = (patch: Partial<RubyPreset>): void => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  };

  const patchRules = (patch: Partial<RubyPreset["rules"]>): void => {
    setDraft((current) =>
      current ? { ...current, rules: { ...current.rules, ...patch } } : current,
    );
  };

  const updateRule = (index: number, patch: Partial<{ surface: string; ruby: string }>): void => {
    setDraft((current) => {
      if (!current) return current;
      const dictionary = current.rules.dictionary.map((entry, i) =>
        i === index ? { ...entry, ...patch } : entry,
      );
      return { ...current, rules: { ...current.rules, dictionary } };
    });
  };

  const addRule = (): void => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        rules: {
          ...current.rules,
          dictionary: [...current.rules.dictionary, { surface: "", ruby: "" }],
        },
      };
    });
  };

  const removeRule = (index: number): void => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        rules: {
          ...current.rules,
          dictionary: current.rules.dictionary.filter((_, i) => i !== index),
        },
      };
    });
  };

  const replacePreset = (next: RubyPreset): void => {
    setPresets((current) => {
      const exists = current.some((preset) => preset.id === next.id);
      return exists ? current.map((preset) => (preset.id === next.id ? next : preset)) : [...current, next];
    });
  };

  const save = async (): Promise<void> => {
    if (!draft) return;
    const name = draft.name.trim();
    if (name === "") {
      setError("プリセット名を入力してください");
      return;
    }
    const rules = {
      dictionary: draft.rules.dictionary
        .map((entry) => ({ surface: entry.surface.trim(), ruby: entry.ruby.trim() }))
        .filter((entry) => entry.surface !== "" && entry.ruby !== ""),
      emphWords: parseEmphWords(emphWordsText),
      maxRubyLength: draft.rules.maxRubyLength,
    };

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        name,
        workId: draft.workId,
        rubyStyle: draft.rubyStyle,
        emphStyle: draft.emphStyle,
        rules,
      };
      const response = await fetch(isNew ? "/api/ruby-presets" : `/api/ruby-presets/${draft.id}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { preset?: RubyPreset; error?: string };
      if (!response.ok || !data.preset) throw new Error(data.error ?? "保存に失敗しました");

      replacePreset(data.preset);
      setSelectedId(data.preset.id);
      setDraft({ ...data.preset, rules: { ...data.preset.rules } });
      setEmphWordsText(data.preset.rules.emphWords.join(" "));
      setNotice("保存しました");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!draft || draft.id === "") return;
    if (!(await askConfirm(`「${draft.name}」を削除します。よろしいですか？`, "削除する"))) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/ruby-presets/${draft.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "削除に失敗しました");
      const remaining = presets.filter((preset) => preset.id !== draft.id);
      setPresets(remaining);
      const next = remaining[0];
      if (next) {
        selectPreset(next);
      } else {
        setSelectedId(null);
        setDraft(null);
        setEmphWordsText("");
      }
      setNotice("削除しました");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (): Promise<void> => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/ruby-presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${draft.name} のコピー`,
          workId: draft.workId,
          rubyStyle: draft.rubyStyle,
          emphStyle: draft.emphStyle,
          rules: draft.rules,
        }),
      });
      const data = (await response.json()) as { preset?: RubyPreset; error?: string };
      if (!response.ok || !data.preset) throw new Error(data.error ?? "複製に失敗しました");
      replacePreset(data.preset);
      selectPreset(data.preset);
      setNotice("複製しました");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runPreview = async (): Promise<void> => {
    if (!draft || draft.id === "") {
      setError("プレビューするには先に保存してください");
      return;
    }
    if (previewText.trim() === "") {
      setError("プレビュー用のテキストを入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/ruby-presets/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, presetId: draft.id, text: previewText }),
      });
      const data = (await response.json()) as {
        segments?: AnnotatedSegment[];
        error?: string;
      };
      if (!response.ok || !data.segments) throw new Error(data.error ?? "プレビューに失敗しました");
      setPreview(data.segments);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <section className="border border-neutral-800 bg-neutral-950/40">
        <header className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
          <h2 className="text-xs font-bold text-neutral-200">プリセット</h2>
          <button type="button" className={secondaryButtonClass} onClick={startNew} disabled={busy}>
            ＋ 新規
          </button>
        </header>
        <ul className="max-h-[520px] overflow-y-auto">
          {sortedPresets.length === 0 ? (
            <li className="px-3 py-4 text-xs text-neutral-500">
              プリセットがありません。「＋ 新規」から作成してください。
            </li>
          ) : (
            sortedPresets.map((preset) => {
              const active = preset.id === selectedId;
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    onClick={() => selectPreset(preset)}
                    className={`w-full border-b border-neutral-900 px-3 py-2 text-left transition-colors ${
                      active
                        ? "bg-emerald-950 text-emerald-300"
                        : "text-neutral-300 hover:bg-neutral-900"
                    }`}
                  >
                    <span className="block truncate text-xs">{preset.name}</span>
                    <span className="mt-0.5 block text-[10px] text-neutral-500">
                      {preset.workId === null ? "全作品共通" : "この作品のみ"} /{" "}
                      {rubyStyleBadge(preset.rubyStyle)} / {EMPH_STYLE_LABELS[preset.emphStyle]}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </section>

      <section className="border border-neutral-800 bg-neutral-950/40">
        {draft === null ? (
          <div className="px-4 py-10 text-center text-xs text-neutral-500">
            左の一覧からプリセットを選ぶか、「＋ 新規」で作成してください。
          </div>
        ) : (
          <div className="space-y-4 p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-bold text-neutral-200">
                {isNew ? "新しいプリセット" : draft.name}
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={primaryButtonClass}
                  onClick={() => void save()}
                  disabled={busy}
                >
                  {isNew ? "作成" : "保存"}
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => void duplicate()}
                  disabled={busy || isNew}
                >
                  複製
                </button>
                <button
                  type="button"
                  className={dangerButtonClass}
                  onClick={() => void remove()}
                  disabled={busy || isNew}
                >
                  削除
                </button>
              </div>
            </div>

            {error ? (
              <p className="border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-300">{error}</p>
            ) : null}
            {notice ? (
              <p className="border border-emerald-900 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
                {notice}
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="ruby-preset-name">
                  プリセット名
                </label>
                <input
                  id="ruby-preset-name"
                  className={inputClass}
                  value={draft.name}
                  onChange={(event) => patchDraft({ name: event.target.value })}
                  placeholder="例: なろう向け"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="ruby-preset-scope">
                  適用範囲
                </label>
                <select
                  id="ruby-preset-scope"
                  className={inputClass}
                  value={draft.workId === null ? "global" : "work"}
                  onChange={(event) =>
                    patchDraft({ workId: event.target.value === "global" ? null : workId })
                  }
                >
                  <option value="work">この作品のみ</option>
                  <option value="global">全作品共通</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="ruby-preset-ruby-style">
                  ルビを振る対象
                </label>
                <select
                  id="ruby-preset-ruby-style"
                  className={inputClass}
                  value={draft.rubyStyle}
                  onChange={(event) => patchDraft({ rubyStyle: event.target.value as RubyStyle })}
                >
                  {RUBY_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {RUBY_STYLE_LABELS[style]}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-neutral-500">{RUBY_STYLE_HINTS[draft.rubyStyle]}</p>
              </div>
              <div>
                <label className={labelClass} htmlFor="ruby-preset-emph-style">
                  圏点スタイル
                </label>
                <select
                  id="ruby-preset-emph-style"
                  className={inputClass}
                  value={draft.emphStyle}
                  onChange={(event) => patchDraft({ emphStyle: event.target.value as EmphStyle })}
                >
                  {EMPH_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {EMPH_STYLE_LABELS[style]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="ruby-preset-max-length">
                  ルビを振る最大文字数
                </label>
                <input
                  id="ruby-preset-max-length"
                  type="number"
                  min={1}
                  max={200}
                  className={inputClass}
                  value={draft.rules.maxRubyLength}
                  onChange={(event) =>
                    patchRules({ maxRubyLength: Number(event.target.value) || 1 })
                  }
                />
                <p className="mt-1 text-[10px] text-neutral-500">
                  基底がこの長さを超える語にはルビを振りません。
                </p>
              </div>
              <div>
                <label className={labelClass} htmlFor="ruby-preset-emph-words">
                  自動で圏点を振る語（空白・カンマ区切り）
                </label>
                <input
                  id="ruby-preset-emph-words"
                  className={inputClass}
                  value={emphWordsText}
                  onChange={(event) => setEmphWordsText(event.target.value)}
                  placeholder="例: しかし まさか 絶対"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold text-neutral-200">
                  辞書（表記 → 読み） {draft.rules.dictionary.length} 件
                </h3>
                <button type="button" className={secondaryButtonClass} onClick={addRule} disabled={busy}>
                  ＋ 行を追加
                </button>
              </div>
              {draft.rules.dictionary.length === 0 ? (
                <p className="border border-dashed border-neutral-800 px-3 py-3 text-[11px] text-neutral-500">
                  辞書が空です。世界観用語や人物名の読みを登録すると、選択範囲に自動でルビを振れます。
                </p>
              ) : (
                <ul className="space-y-2">
                  {draft.rules.dictionary.map((entry, index) => (
                    <li key={index} className="flex items-center gap-2">
                      <input
                        className={inputClass}
                        value={entry.surface}
                        placeholder="表記（例: 世界観）"
                        aria-label={`辞書 ${index + 1} 件目の表記`}
                        onChange={(event) => updateRule(index, { surface: event.target.value })}
                      />
                      <span className="text-xs text-neutral-500">→</span>
                      <input
                        className={inputClass}
                        value={entry.ruby}
                        placeholder="読み（例: せかいかん）"
                        aria-label={`辞書 ${index + 1} 件目の読み`}
                        onChange={(event) => updateRule(index, { ruby: event.target.value })}
                      />
                      <button
                        type="button"
                        className={dangerButtonClass}
                        onClick={() => removeRule(index)}
                        disabled={busy}
                        aria-label={`辞書 ${index + 1} 件目を削除`}
                      >
                        削除
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-neutral-800 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold text-neutral-200">プレビュー</h3>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => void runPreview()}
                  disabled={busy || isNew}
                >
                  このプリセットで試す
                </button>
              </div>
              <p className="mb-2 text-[10px] text-neutral-500">
                保存済みの内容で確認します（作品の世界観用語・人物名も辞書に加えて適用）。
              </p>
              <textarea
                className={`${inputClass} min-h-[60px]`}
                value={previewText}
                onChange={(event) => setPreviewText(event.target.value)}
                aria-label="プレビュー用テキスト"
              />
              {preview ? (
                <p className="mt-2 border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm leading-relaxed text-neutral-100">
                  {preview.map((segment, index) => (
                    <span key={index}>
                      {segment.ruby ? (
                        <ruby>
                          {segment.text}
                          <rt className="text-[10px] text-neutral-400">{segment.ruby}</rt>
                        </ruby>
                      ) : segment.emph ? (
                        <em style={{ fontStyle: "normal", textEmphasis: "filled dot" }}>
                          {segment.text}
                        </em>
                      ) : (
                        segment.text
                      )}
                    </span>
                  ))}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
