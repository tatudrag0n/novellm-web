"use client";

import type { DragEvent, PointerEvent, ReactNode } from "react";
import {
  EDITOR_BLOCK_LABELS,
  LANE_LABELS,
  type EditorBlockId,
  type Lane,
} from "@/lib/works/editor-layout";

export type MoveDirection = "up" | "down" | "left" | "right";

const MOVE_BUTTONS: { direction: MoveDirection; arrow: string; text: string }[] = [
  { direction: "up", arrow: "↑", text: "上へ" },
  { direction: "down", arrow: "↓", text: "下へ" },
  { direction: "left", arrow: "←", text: "左へ" },
  { direction: "right", arrow: "→", text: "右へ" },
];

export interface EditorBlockFrameProps {
  blockId: EditorBlockId;
  lane: Lane;
  /** 何列目に置くか(1 始まり) */
  column: number;
  /** 何行目から置くか(1 始まり) */
  rowStart: number;
  /** レーンの最終ブロックは残りの高さいっぱいまで伸ばす */
  stretchToEnd: boolean;
  editMode: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  canMove: Record<MoveDirection, boolean>;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onMove: (direction: MoveDirection) => void;
  /** 編集モードのヘッダーに置く追加ボタン(隠す / 表示する) */
  headerAction?: { label: string; onClick: () => void };
  /** 伸ばさないときの最小の高さ */
  minHeight?: string;
  /** 明示的な高さ(px)。未指定なら従来の伸縮ルール */
  explicitHeight?: number;
  /** 中身の高さで固定する(ツールバーのようにクリップされてはいけないブロック用) */
  contentSized?: boolean;
  /** 高さ変更ハンドル(編集モードのみ描画) */
  heightHandle?: {
    value: number | null;
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
    onDoubleClick: () => void;
  };
  children: ReactNode;
}

/**
 * 配置編集の枠。ブロックは常に同じ親(grid)の中でレンダリングし、
 * 位置は grid-column / grid-row だけで変える(アンマウントしない)。
 */
export function EditorBlockFrame({
  blockId,
  lane,
  column,
  rowStart,
  stretchToEnd,
  editMode,
  dropBefore,
  dropAfter,
  canMove,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onMove,
  headerAction,
  minHeight,
  explicitHeight,
  contentSized,
  heightHandle,
  children,
}: EditorBlockFrameProps) {
  const label = EDITOR_BLOCK_LABELS[blockId];
  const hasExplicitHeight = explicitHeight !== undefined;

  return (
    <div
      data-editor-block={blockId}
      className={`relative flex min-h-0 min-w-0 flex-col ${
        editMode ? "border border-dashed border-emerald-800" : ""
      }`}
      style={{
        gridColumn: column,
        gridRow: stretchToEnd ? `${rowStart} / -1` : `${rowStart}`,
        height: hasExplicitHeight ? `${explicitHeight}px` : undefined,
        minHeight: hasExplicitHeight ? undefined : stretchToEnd ? undefined : minHeight,
        alignSelf: hasExplicitHeight || contentSized ? "start" : undefined,
      }}
      draggable={editMode}
      onDragStart={editMode ? onDragStart : undefined}
      onDragEnd={editMode ? onDragEnd : undefined}
      onDragOver={editMode ? onDragOver : undefined}
      onDrop={editMode ? onDrop : undefined}
    >
      {editMode && (
        <div className="flex shrink-0 items-center gap-1 border-b border-emerald-900/60 bg-emerald-950/40 px-2 py-1 text-[10px] text-emerald-300">
          <span aria-hidden="true" title="ドラッグで移動" className="cursor-grab select-none text-neutral-400">
            ⠿
          </span>
          <span className="font-semibold">{label}</span>
          <span className="bg-emerald-950 px-1 text-[9px] text-emerald-300">{LANE_LABELS[lane]}</span>
          <div className="ml-auto flex items-center gap-0.5">
            {headerAction && (
              <button
                type="button"
                onClick={headerAction.onClick}
                className="mr-1 border border-emerald-700 px-1.5 py-0.5 text-[10px] text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white max-sm:px-2.5 max-sm:py-1.5"
              >
                {headerAction.label}
              </button>
            )}
            {MOVE_BUTTONS.map(({ direction, arrow, text }) => (
              <button
                key={direction}
                type="button"
                aria-label={`${label}を${text}`}
                title={`${label}を${text}`}
                disabled={!canMove[direction]}
                onClick={() => onMove(direction)}
                className="border border-neutral-700 px-1 text-[10px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-30 max-sm:px-2 max-sm:py-1"
              >
                {arrow}
              </button>
            ))}
          </div>
        </div>
      )}
      {dropBefore && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 bg-emerald-400" />
      )}
      {dropAfter && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-0.5 bg-emerald-400" />
      )}
      <div
        className={`flex min-h-0 flex-1 flex-col ${
          editMode ? "pointer-events-none select-none opacity-60" : ""
        }`}
      >
        {children}
      </div>
      {editMode && heightHandle && (
        <>
          {heightHandle.value !== null && (
            <span className="pointer-events-none absolute bottom-2 right-1 z-20 bg-emerald-950/80 px-1 text-[9px] text-emerald-300">
              {heightHandle.value}px
            </span>
          )}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={`${label}の高さを変更`}
            title="ドラッグで高さを変更(ダブルクリックで自動に戻す)"
            onPointerDown={heightHandle.onPointerDown}
            onPointerMove={heightHandle.onPointerMove}
            onPointerUp={heightHandle.onPointerUp}
            onPointerCancel={heightHandle.onPointerCancel}
            onDoubleClick={heightHandle.onDoubleClick}
            className="absolute inset-x-0 bottom-0 z-20 flex h-2 cursor-row-resize items-center justify-center bg-emerald-500/20 transition-colors hover:bg-emerald-400/50"
          >
            <span className="h-0.5 w-8 bg-emerald-300/70" />
          </div>
        </>
      )}
    </div>
  );
}
