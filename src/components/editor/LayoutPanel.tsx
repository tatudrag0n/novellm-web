"use client";

/**
 * レイアウト編集パネル。
 *
 * 使い方(Lead 側の統合):
 *   <LayoutPanel workId={workId} />
 * を NovelEditor の FormatToolbar 内(ツールバーの行)へ置くだけでよい。
 * 読み込み・自動保存・エディタへの適用までこのコンポーネントで完結する。
 *
 * 適用方法:
 *   1. `.novel-editor-container` へ CSS カスタムプロパティを流し込む <style> を描画
 *   2. 同要素へ data-layout / data-direction / data-font / data-columns / data-page-view を付与
 *      (要素がまだ無い場合は MutationObserver で描画を待つ)
 *   → src/app/globals.css 側の組版ルールがこの属性と変数を参照する
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  applyLayoutToDom,
  buildLayoutStyleSheet,
  LAYOUT_STYLE_ELEMENT_ID,
} from "@/lib/layout/css";
import { loadLayout, saveLayout } from "@/lib/layout/store";
import {
  DEFAULT_LAYOUT,
  LAYOUT_FONT_STACKS,
  LAYOUT_LIMITS,
  LAYOUT_PRESETS,
  LAYOUT_THEME_COLORS,
  normalizeLayout,
  type LayoutNumericKey,
  type WorkLayout,
} from "@/lib/layout/types";

/** 自動保存までの待ち時間(ms)。スライダー連続操作をまとめる */
const SAVE_DELAY_MS = 600;

export interface LayoutPanelProps {
  workId: string;
  /** レイアウトが変わったときの通知(任意)。外部プレビューや独自保存に使う */
  onLayoutChange?: (layout: WorkLayout) => void;
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <span className="text-[11px] text-neutral-400">{label}</span>
      <div className="mt-1 flex">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`flex-1 border px-2 py-1 text-xs transition-colors ${
                active
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-neutral-700 bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RangeField({
  label,
  value,
  limitKey,
  format,
  onChange,
}: {
  label: string;
  value: number;
  limitKey: LayoutNumericKey;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const limit = LAYOUT_LIMITS[limitKey];
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[11px] text-neutral-400">
        <span>{label}</span>
        <span className="tabular-nums text-neutral-200">{format(value)}</span>
      </span>
      <input
        type="range"
        min={limit.min}
        max={limit.max}
        step={limit.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 w-full accent-emerald-600"
      />
    </label>
  );
}

export function LayoutPanel({ workId, onLayoutChange }: LayoutPanelProps) {
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<WorkLayout>(DEFAULT_LAYOUT);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");

  const panelId = useId();
  const dirtyRef = useRef(false);
  const onChangeRef = useRef(onLayoutChange);

  useEffect(() => {
    onChangeRef.current = onLayoutChange;
  }, [onLayoutChange]);

  // 作品が変わったら読み直す(状態更新はすべて非同期コールバック内で行う)
  useEffect(() => {
    let cancelled = false;
    let failed = false;
    dirtyRef.current = false;
    void loadLayout(workId, {
      onError: (message) => {
        failed = true;
        if (!cancelled) setError(message);
      },
    }).then((next) => {
      if (cancelled) return;
      setLayout(next);
      setLoaded(true);
      setSaveState("idle");
      if (!failed) setError(null);
    });
    return () => {
      cancelled = true;
    };
  }, [workId]);

  // エディタ本体へ適用(要素が後から描画される場合も追いかける)
  useEffect(() => {
    const applied = applyLayoutToDom(layout);
    if (applied || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      if (applyLayoutToDom(layout)) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [layout]);

  // 自動保存(デバウンス)
  useEffect(() => {
    if (!loaded || !dirtyRef.current) return;
    const timer = window.setTimeout(() => {
      setSaveState("saving");
      void saveLayout(workId, layout)
        .then(() => {
          dirtyRef.current = false;
          setSaveState("saved");
          setError(null);
        })
        .catch((saveError: unknown) => {
          setSaveState("idle");
          setError(
            saveError instanceof Error && saveError.message !== ""
              ? saveError.message
              : "レイアウト設定を保存できませんでした。",
          );
        });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [layout, loaded, workId]);

  // 外部向け通知
  useEffect(() => {
    if (!loaded) return;
    onChangeRef.current?.(layout);
  }, [layout, loaded]);

  // Esc で閉じる
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const update = useCallback((patch: Partial<WorkLayout>) => {
    dirtyRef.current = true;
    setLayout((previous) => normalizeLayout({ ...previous, ...patch }));
  }, []);

  const resetLayout = useCallback(() => {
    dirtyRef.current = true;
    setLayout({ ...DEFAULT_LAYOUT });
  }, []);

  const previewStyle = useMemo<CSSProperties>(() => {
    const vertical = layout.direction === "vertical";
    return {
      fontFamily: LAYOUT_FONT_STACKS[layout.fontFamily],
      fontSize: `${layout.fontSize}px`,
      lineHeight: layout.lineHeight,
      letterSpacing: `${layout.letterSpacing}em`,
      maxWidth: "none",
      margin: 0,
      padding: `${Math.min(layout.padding, 24)}px`,
      writingMode: vertical ? "vertical-rl" : "horizontal-tb",
      height: vertical ? `${Math.min(layout.charsPerLine, 12)}em` : "auto",
      columnCount: layout.columns,
      columnGap: layout.columns === 2 ? `${layout.columnGap}em` : "normal",
      background: LAYOUT_THEME_COLORS[layout.theme].bg,
      color: LAYOUT_THEME_COLORS[layout.theme].fg,
      overflow: "hidden",
    };
  }, [layout]);

  const previewParagraphStyle = useMemo<CSSProperties>(
    () => ({ marginBlockEnd: `${layout.paragraphSpacing}em`, textIndent: `${layout.indent}em` }),
    [layout.paragraphSpacing, layout.indent],
  );

  const statusLabel = !loaded
    ? "読み込み中…"
    : saveState === "saving"
      ? "保存中…"
      : saveState === "saved"
        ? "保存しました"
        : "変更は自動保存";

  return (
    <div className="relative">
      <style id={LAYOUT_STYLE_ELEMENT_ID}>{buildLayoutStyleSheet(layout)}</style>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        title="レイアウト(縦書き・字詰め・余白・段組)"
        className={`px-2 py-1 text-xs transition-colors max-sm:px-3 max-sm:py-2 ${
          open ? "bg-neutral-800 text-neutral-100" : "text-neutral-300 hover:bg-neutral-800"
        }`}
      >
        レイアウト
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="レイアウト設定"
          className="absolute left-0 top-full z-30 mt-1 max-h-[70vh] w-[320px] overflow-y-auto border border-neutral-700 bg-neutral-900 p-3 shadow-2xl max-sm:fixed max-sm:inset-x-3 max-sm:top-12 max-sm:z-50 max-sm:max-h-[85vh] max-sm:w-auto"
        >
          <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
            <span className="text-xs text-neutral-200">レイアウト</span>
            <span className="flex items-center gap-2">
              <span className="text-[10px] text-neutral-500">{statusLabel}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="レイアウト設定を閉じる"
                className="hidden px-2 py-1 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200 max-sm:block"
              >
                閉じる
              </button>
            </span>
          </div>

          <div className="mt-2">
            <span className="text-[11px] text-neutral-400">プリセット</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {LAYOUT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => update(preset.patch)}
                  className="border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300 max-sm:py-1.5"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Segmented
              label="組み方向"
              value={layout.direction}
              options={[
                { value: "horizontal", label: "横書き" },
                { value: "vertical", label: "縦書き" },
              ]}
              onChange={(direction) => update({ direction })}
            />
            <Segmented
              label="配色"
              value={layout.theme}
              options={[
                { value: "default", label: "標準" },
                { value: "paper", label: "紙" },
                { value: "sepia", label: "セピア" },
                { value: "night", label: "夜" },
              ]}
              onChange={(theme) => update({ theme })}
            />
          </div>
          <div className="mt-2">
            <Segmented
              label="フォント"
              value={layout.fontFamily}
              options={[
                { value: "serif", label: "明朝" },
                { value: "sans", label: "ゴシック" },
                { value: "round", label: "丸ゴシック" },
                { value: "mono", label: "等幅" },
              ]}
              onChange={(fontFamily) => update({ fontFamily })}
            />
          </div>

          <div className="mt-3 space-y-2">
            <RangeField
              label="文字サイズ"
              limitKey="fontSize"
              value={layout.fontSize}
              format={(value) => `${value}px`}
              onChange={(fontSize) => update({ fontSize })}
            />
            <RangeField
              label="行間"
              limitKey="lineHeight"
              value={layout.lineHeight}
              format={(value) => `${value.toFixed(2)}倍`}
              onChange={(lineHeight) => update({ lineHeight })}
            />
            <RangeField
              label="字間"
              limitKey="letterSpacing"
              value={layout.letterSpacing}
              format={(value) => `${value.toFixed(2)}em`}
              onChange={(letterSpacing) => update({ letterSpacing })}
            />
            <RangeField
              label="余白"
              limitKey="padding"
              value={layout.padding}
              format={(value) => `${value}px`}
              onChange={(padding) => update({ padding })}
            />
            <div className="grid grid-cols-2 gap-2">
              <RangeField
                label="1行の文字数"
                limitKey="charsPerLine"
                value={layout.charsPerLine}
                format={(value) => `${value}字`}
                onChange={(charsPerLine) => update({ charsPerLine })}
              />
              <RangeField
                label="1ページの行数"
                limitKey="linesPerPage"
                value={layout.linesPerPage}
                format={(value) => `${value}行`}
                onChange={(linesPerPage) => update({ linesPerPage })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <RangeField
                label="段落の間隔"
                limitKey="paragraphSpacing"
                value={layout.paragraphSpacing}
                format={(value) => `${value.toFixed(2)}em`}
                onChange={(paragraphSpacing) => update({ paragraphSpacing })}
              />
              <RangeField
                label="字下げ"
                limitKey="indent"
                value={layout.indent}
                format={(value) => (value === 0 ? "なし" : `${value.toFixed(2)}em`)}
                onChange={(indent) => update({ indent })}
              />
            </div>
            <RangeField
              label="ルビの大きさ"
              limitKey="rubyScale"
              value={layout.rubyScale}
              format={(value) => `${value.toFixed(2)}倍`}
              onChange={(rubyScale) => update({ rubyScale })}
            />
            <Segmented
              label="段組"
              value={layout.columns}
              options={[
                { value: 1, label: "1段" },
                { value: 2, label: "2段" },
              ]}
              onChange={(columns) => update({ columns })}
            />
            {layout.columns === 2 && (
              <RangeField
                label="段組の間隔"
                limitKey="columnGap"
                value={layout.columnGap}
                format={(value) => `${value.toFixed(2)}em`}
                onChange={(columnGap) => update({ columnGap })}
              />
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-neutral-800 pt-2">
            <label className="flex items-center gap-2 text-[11px] text-neutral-300">
              <input
                type="checkbox"
                checked={layout.pageView}
                onChange={(event) => update({ pageView: event.target.checked })}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              ページビュー(紙面風)
            </label>
            <button
              type="button"
              onClick={resetLayout}
              className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              初期値に戻す
            </button>
          </div>

          <div className="mt-3 border border-neutral-800 bg-neutral-950">
            <p className="border-b border-neutral-800 px-2 py-1 text-[10px] text-neutral-500">
              プレビュー
            </p>
            <div className="overflow-hidden">
              <div className="novel-editor" style={previewStyle}>
                <p style={previewParagraphStyle}>
                  彼は
                  <ruby>
                    静寂<rt>しじつ</rt>
                  </ruby>
                  と
                  <span data-emph="dot">呟</span>
                  いた。
                </p>
                <p style={previewParagraphStyle}>字詰めと余白の見本です。</p>
              </div>
            </div>
          </div>

          {error && <p className="mt-2 text-[10px] leading-relaxed text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}

export default LayoutPanel;
