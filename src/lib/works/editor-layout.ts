/**
 * 作品編集画面(/works/[id])のブロック配置モデル。
 *
 * 画面を「左カラム / メイン / 右カラム」の 3 レーンに分け、各レーンの中の
 * ブロック順を保持する。配置は端末ごとに localStorage へ保存する。
 * ※ サイト共通レイアウト(/settings/site)とは別物。
 */

/** localStorage のキー */
export const EDITOR_LAYOUT_STORAGE_KEY = "novellm:works-editor-layout:v1";

export type Lane = "left" | "main" | "right";

/** レーンの並び順(左→メイン→右) */
export const LANES: readonly Lane[] = ["left", "main", "right"] as const;

export const LANE_LABELS: Record<Lane, string> = {
  left: "左カラム",
  main: "メイン",
  right: "右カラム",
};

export type EditorBlockId = "toolbar" | "outline" | "body" | "ai" | "revisions";

/** ブロックの表示順の基準(この順で React に並べ、位置は CSS で決める) */
export const EDITOR_BLOCK_IDS: readonly EditorBlockId[] = [
  "toolbar",
  "outline",
  "body",
  "ai",
  "revisions",
] as const;

export const EDITOR_BLOCK_LABELS: Record<EditorBlockId, string> = {
  toolbar: "ツールバー",
  outline: "話一覧",
  body: "本文",
  ai: "AIパネル",
  revisions: "保存履歴",
};

export interface EditorLayout {
  version: 1;
  lanes: Record<Lane, EditorBlockId[]>;
}

/** 既定配置: 左=話一覧 / メイン=ツールバー→本文 / 右=保存履歴→AIパネル */
export const DEFAULT_EDITOR_LAYOUT: EditorLayout = {
  version: 1,
  lanes: {
    left: ["outline"],
    main: ["toolbar", "body"],
    right: ["revisions", "ai"],
  },
};

function emptyLanes(): Record<Lane, EditorBlockId[]> {
  return { left: [], main: [], right: [] };
}

function cloneLanes(lanes: Record<Lane, EditorBlockId[]>): Record<Lane, EditorBlockId[]> {
  return { left: [...lanes.left], main: [...lanes.main], right: [...lanes.right] };
}

export function isEditorBlockId(value: unknown): value is EditorBlockId {
  return typeof value === "string" && (EDITOR_BLOCK_IDS as readonly string[]).includes(value);
}

/** ブロックが既定で入るレーン */
export function defaultLaneOf(id: EditorBlockId): Lane {
  for (const lane of LANES) {
    if (DEFAULT_EDITOR_LAYOUT.lanes[lane].includes(id)) return lane;
  }
  return "main";
}

/** ブロックが入っているレーン(見つからなければ null) */
export function laneOfBlock(layout: EditorLayout, id: EditorBlockId): Lane | null {
  for (const lane of LANES) {
    if (layout.lanes[lane].includes(id)) return lane;
  }
  return null;
}

/** 既定配置の複製を返す */
export function resetEditorLayout(): EditorLayout {
  return { version: 1, lanes: cloneLanes(DEFAULT_EDITOR_LAYOUT.lanes) };
}

/**
 * 保存された JSON をレイアウトへ復元する。壊れていても必ず既定配置へフォールバックする。
 * - 未知のブロック ID は捨てる
 * - 重複 ID は最初の 1 つだけ残す
 * - 欠落 ID は既定の位置へ補完する
 */
export function parseEditorLayout(raw: string | null): EditorLayout {
  if (raw === null || raw === "") return resetEditorLayout();

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return resetEditorLayout();
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return resetEditorLayout();

  const candidate = data as { version?: unknown; lanes?: unknown };
  if (candidate.version !== 1) return resetEditorLayout();
  if (candidate.lanes === null || typeof candidate.lanes !== "object") return resetEditorLayout();

  const lanes = emptyLanes();
  const seen = new Set<EditorBlockId>();
  for (const lane of LANES) {
    const list = (candidate.lanes as Record<string, unknown>)[lane];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!isEditorBlockId(item)) continue;
      if (seen.has(item)) continue;
      seen.add(item);
      lanes[lane].push(item);
    }
  }

  // 欠落ブロックは既定の位置(直前の既定ブロックの後ろ)へ差し込む
  for (const lane of LANES) {
    const defaults = DEFAULT_EDITOR_LAYOUT.lanes[lane];
    for (let i = 0; i < defaults.length; i++) {
      const id = defaults[i];
      if (seen.has(id)) continue;
      seen.add(id);
      let insertAt = i === 0 ? 0 : lanes[lane].length;
      for (let j = i - 1; j >= 0; j--) {
        const pos = lanes[lane].indexOf(defaults[j]);
        if (pos >= 0) {
          insertAt = pos + 1;
          break;
        }
      }
      lanes[lane].splice(Math.max(0, Math.min(insertAt, lanes[lane].length)), 0, id);
    }
  }

  return { version: 1, lanes };
}

/** レイアウトを保存用 JSON にする(キー順は固定) */
export function serializeEditorLayout(layout: EditorLayout): string {
  return JSON.stringify({
    version: 1,
    lanes: {
      left: [...layout.lanes.left],
      main: [...layout.lanes.main],
      right: [...layout.lanes.right],
    },
  });
}

/**
 * ブロックを別のレーン・別の位置へ動かした新しいレイアウトを返す(元は変更しない)。
 * `toIndex` は「移動後のレーンでの最終位置」。範囲外は 0〜末尾へ丸める。
 */
export function moveBlock(
  layout: EditorLayout,
  id: EditorBlockId,
  toLane: Lane,
  toIndex: number,
): EditorLayout {
  const lanes = cloneLanes(layout.lanes);
  const fromLane = LANES.find((lane) => lanes[lane].includes(id));
  if (!fromLane) return { version: 1, lanes };

  lanes[fromLane] = lanes[fromLane].filter((item) => item !== id);
  const target = lanes[toLane];
  const rawIndex = Number.isFinite(toIndex) ? Math.trunc(toIndex) : target.length;
  const index = Math.max(0, Math.min(rawIndex, target.length));
  target.splice(index, 0, id);

  return { version: 1, lanes };
}
