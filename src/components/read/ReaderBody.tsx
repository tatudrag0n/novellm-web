"use client";

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { layoutDataAttributes } from "@/lib/layout/css";
import { layoutToCssVars, type LayoutDirection, type WorkLayout } from "@/lib/layout/types";
import {
  READER_CHARS_PER_LINE,
  READER_FONT_SIZES,
  READER_FONT_SIZE_LABEL,
  READER_FONT_SIZE_PX,
  READER_LINE_HEIGHT,
  READER_PREFS_STORAGE_KEY,
  parseReaderPrefs,
  serializeReaderPrefs,
  type ReaderFontSize,
  type ReaderPrefs,
} from "@/lib/read/reader-prefs";
import { DocRenderer } from "./DocRenderer";


/* localStorage の読者設定を useSyncExternalStore で購読するための小さなストア */
const readerPrefsListeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedPrefs: ReaderPrefs | null = null;

function subscribeReaderPrefs(listener: () => void): () => void {
  readerPrefsListeners.add(listener);
  return () => readerPrefsListeners.delete(listener);
}

function writeReaderPrefs(next: ReaderPrefs): void {
  try {
    window.localStorage.setItem(READER_PREFS_STORAGE_KEY, serializeReaderPrefs(next));
  } catch {
    // 保存できなくても表示の切替自体は続ける
  }
  cachedRaw = serializeReaderPrefs(next);
  cachedPrefs = next;
  readerPrefsListeners.forEach((listener) => listener());
}

function getReaderPrefsSnapshot(fallback: ReaderPrefs): ReaderPrefs {
  const raw = window.localStorage.getItem(READER_PREFS_STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedPrefs = parseReaderPrefs(raw);
  }
  return cachedPrefs ?? fallback;
}

/**
 * 公開読書ページの本文。作者のレイアウト（フォント・紙面色・ルビ等）は尊重しつつ、
 * 向き（縦書き/横書き）と文字サイズは読者が選べる。選択は localStorage に保存する。
 * 未保存のときは作者レイアウトの向きを既定にする。
 */
export function ReaderBody({
  docJson,
  authorLayout,
}: {
  docJson: string;
  authorLayout: WorkLayout;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // 保存済みの読者設定を外部ストアとして読む（サーバー描画時は作者レイアウトの向き）
  const serverPrefs = useRef<ReaderPrefs>({
    direction: authorLayout.direction,
    fontSize: "m",
  }).current;
  const prefs = useSyncExternalStore(
    subscribeReaderPrefs,
    () => getReaderPrefsSnapshot(serverPrefs),
    () => serverPrefs,
  );

  const update = (patch: Partial<ReaderPrefs>) => {
    writeReaderPrefs({ ...prefs, ...patch });
  };

  const isVertical = prefs.direction === "vertical";

  // 縦書きに切り替えたら、読み始め（右端）へ戻す
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isVertical) return;
    // vertical-rl では読み始め（右端）が scrollLeft=0、読み進めると負方向へ動く
    el.scrollLeft = 0;
    el.scrollTop = 0;
  }, [isVertical, prefs.fontSize]);

  const layout: WorkLayout = {
    ...authorLayout,
    direction: prefs.direction,
    fontSize: READER_FONT_SIZE_PX[prefs.fontSize],
    lineHeight: READER_LINE_HEIGHT,
    charsPerLine: READER_CHARS_PER_LINE,
    columns: 1,
    pageView: false,
  };
  const attrs = layoutDataAttributes(layout);
  const vars = layoutToCssVars(layout) as CSSProperties;

  const toggleButton = (active: boolean) =>
    `min-h-9 px-3 py-1.5 text-sm transition-colors ${
      active
        ? "bg-emerald-600 font-semibold text-white"
        : "text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
    }`;

  const directionButton = (direction: LayoutDirection, label: string) => (
    <button
      type="button"
      aria-pressed={prefs.direction === direction}
      onClick={() => update({ direction })}
      className={toggleButton(prefs.direction === direction)}
    >
      {label}
    </button>
  );

  const sizeButton = (size: ReaderFontSize) => (
    <button
      type="button"
      key={size}
      aria-pressed={prefs.fontSize === size}
      aria-label={`文字サイズ${READER_FONT_SIZE_LABEL[size]}`}
      onClick={() => update({ fontSize: size })}
      className={toggleButton(prefs.fontSize === size)}
    >
      {READER_FONT_SIZE_LABEL[size]}
    </button>
  );

  return (
    <div className="mt-4">
      <div className="sticky top-2 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border border-neutral-800 bg-neutral-950/95 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">向き</span>
          <div className="flex border border-neutral-700" role="group" aria-label="本文の向き">
            {directionButton("horizontal", "横書き")}
            {directionButton("vertical", "縦書き")}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-500">文字</span>
          <div className="flex border border-neutral-700" role="group" aria-label="文字サイズ">
            {READER_FONT_SIZES.map(sizeButton)}
          </div>
        </div>
        {isVertical && (
          <span className="ml-auto text-xs text-neutral-500">右から左へ、横スクロールで読み進めます</span>
        )}
      </div>

      <div
        key={`${prefs.direction}-${prefs.fontSize}`}
        ref={scrollRef}
        className="novel-editor-container reader-body-container motion-fade-soft mt-3 border border-neutral-800"
        style={vars}
        {...attrs}
      >
        <div className="novel-editor">
          <DocRenderer docJson={docJson} />
        </div>
      </div>
    </div>
  );
}
