/**
 * 作品編集画面(/works/[id])のブロック配置モデル。
 *
 * 画面を「左カラム / メイン / 右カラム」の 3 レーンに分け、各レーンの中の
 * ブロック順と、レーン幅・ブロック高さ(px)を保持する。
 * 配置は端末ごとに localStorage へ保存する。
 * ※ サイト共通レイアウト(/settings/site)とは別物。
 */

/** 現在の保存キー(v2: sizes 付き) */
export const EDITOR_LAYOUT_STORAGE_KEY = "novellm:works-editor-layout:v2";
/** 旧キー(v1: lanes のみ)。読み込み時に v2 が無ければ移行する */
export const EDITOR_LAYOUT_STORAGE_KEY_V1 = "novellm:works-editor-layout:v1";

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

/** レーン幅の下限(7.5rem) */
export const LANE_MIN_PX = 120;
/** レーン幅の上限(左 45rem / 右 60rem) */
export const LANE_MAX_PX: Record<"left" | "right", number> = { left: 720, right: 960 };
/** ブロック高さの下限(6rem) */
export const BLOCK_HEIGHT_MIN_PX = 96;
/** ブロック高さの上限(60rem) */
export const BLOCK_HEIGHT_MAX_PX = 960;

export interface EditorLayoutSizes {
  /** 左右レーンの幅(px)。メインは残り幅 */
  lanes: { left: number; right: number };
  /** ブロックごとの高さ(px)。未指定 / null は自動(既定の伸縮ルール) */
  heights: Partial<Record<EditorBlockId, number | null>>;
}

export const DEFAULT_EDITOR_SIZES: EditorLayoutSizes = {
  lanes: { left: 256, right: 320 },
  heights: {},
};

export interface EditorLayout {
  version: 2;
  lanes: Record<Lane, EditorBlockId[]>;
  sizes: EditorLayoutSizes;
  /** 非表示にするブロック。本文(body)は常に表示するので含めない */
  hidden: EditorBlockId[];
}

/** 非表示にできるブロック(本文以外) */
export const HIDEABLE_BLOCK_IDS: readonly EditorBlockId[] = [
  "toolbar",
  "outline",
  "ai",
  "revisions",
] as const;

export function isHideableBlock(id: EditorBlockId): boolean {
  return (HIDEABLE_BLOCK_IDS as readonly string[]).includes(id);
}

/** 既定配置: 左=話一覧 / メイン=ツールバー→本文 / 右=保存履歴→AIパネル */
export const DEFAULT_EDITOR_LAYOUT: EditorLayout = {
  version: 2,
  lanes: {
    left: ["outline"],
    main: ["toolbar", "body"],
    right: ["revisions", "ai"],
  },
  sizes: DEFAULT_EDITOR_SIZES,
  hidden: [],
};

function emptyLanes(): Record<Lane, EditorBlockId[]> {
  return { left: [], main: [], right: [] };
}

function cloneLanes(lanes: Record<Lane, EditorBlockId[]>): Record<Lane, EditorBlockId[]> {
  return { left: [...lanes.left], main: [...lanes.main], right: [...lanes.right] };
}

function cloneHidden(hidden: EditorBlockId[]): EditorBlockId[] {
  return hidden.filter((id, index) => isHideableBlock(id) && hidden.indexOf(id) === index);
}

function cloneSizes(sizes: EditorLayoutSizes): EditorLayoutSizes {
  return {
    lanes: { left: sizes.lanes.left, right: sizes.lanes.right },
    heights: { ...sizes.heights },
  };
}

/** レーン幅を範囲内(12rem〜40rem/48rem)へ丸める。数値でなければ既定幅 */
export function clampLaneWidth(side: "left" | "right", value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EDITOR_SIZES.lanes[side];
  return Math.min(LANE_MAX_PX[side], Math.max(LANE_MIN_PX, Math.round(value)));
}

/** ブロック高さを範囲内(6rem〜60rem)へ丸める。数値でなければ下限 */
export function clampBlockHeight(value: number): number {
  if (!Number.isFinite(value)) return BLOCK_HEIGHT_MIN_PX;
  return Math.min(BLOCK_HEIGHT_MAX_PX, Math.max(BLOCK_HEIGHT_MIN_PX, Math.round(value)));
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
  return {
    version: 2,
    lanes: cloneLanes(DEFAULT_EDITOR_LAYOUT.lanes),
    sizes: cloneSizes(DEFAULT_EDITOR_SIZES),
    hidden: [],
  };
}

/** 配置プリセット。編集モードの操作バーから 1 押しで適用する */
export const EDITOR_LAYOUT_PRESETS: readonly {
  id: string;
  label: string;
  build: () => EditorLayout;
}[] = [
  { id: "standard", label: "標準配置", build: () => resetEditorLayout() },
  {
    id: "focus",
    label: "本文に集中",
    build: () => ({
      ...resetEditorLayout(),
      hidden: ["outline", "revisions", "ai"],
    }),
  },
  {
    id: "wide",
    label: "本文ワイド",
    build: () => ({
      ...resetEditorLayout(),
      sizes: { lanes: { left: 160, right: 160 }, heights: {} },
    }),
  },
  {
    id: "ai-side",
    label: "AIと並べて書く",
    build: () => ({
      version: 2,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["ai", "revisions"] },
      sizes: { lanes: { left: 224, right: 480 }, heights: {} },
      hidden: [],
    }),
  },
  {
    id: "ai-left",
    label: "左にAI",
    build: () => ({
      version: 2,
      lanes: { left: ["ai"], main: ["toolbar", "body"], right: ["outline", "revisions"] },
      sizes: { lanes: { left: 400, right: 288 }, heights: {} },
      hidden: [],
    }),
  },
];

/** ブロックの表示/非表示を切り替えた新しいレイアウトを返す(本文は隠せない) */
export function withBlockHidden(
  layout: EditorLayout,
  id: EditorBlockId,
  hidden: boolean,
): EditorLayout {
  const next = cloneHidden(layout.hidden);
  if (hidden && isHideableBlock(id) && !next.includes(id)) next.push(id);
  if (!hidden) {
    const index = next.indexOf(id);
    if (index >= 0) next.splice(index, 1);
  }
  return {
    version: 2,
    lanes: cloneLanes(layout.lanes),
    sizes: cloneSizes(layout.sizes),
    hidden: next,
  };
}

export function isBlockHidden(layout: EditorLayout, id: EditorBlockId): boolean {
  return layout.hidden.includes(id);
}

/** sizes を検証する。壊れていても既定値 + 範囲内の値だけで返す */
function parseSizes(raw: unknown): EditorLayoutSizes {
  const sizes: EditorLayoutSizes = cloneSizes(DEFAULT_EDITOR_SIZES);
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return sizes;

  const lanesRaw = (raw as { lanes?: unknown }).lanes;
  if (lanesRaw !== null && typeof lanesRaw === "object") {
    for (const side of ["left", "right"] as const) {
      const value = (lanesRaw as Record<string, unknown>)[side];
      if (typeof value === "number") sizes.lanes[side] = clampLaneWidth(side, value);
    }
  }

  const heightsRaw = (raw as { heights?: unknown }).heights;
  if (heightsRaw !== null && typeof heightsRaw === "object") {
    for (const id of EDITOR_BLOCK_IDS) {
      const value = (heightsRaw as Record<string, unknown>)[id];
      // 数値以外(null / 文字列 / undefined)は「自動」として捨てる
      if (typeof value === "number") sizes.heights[id] = clampBlockHeight(value);
    }
  }

  return sizes;
}

/**
 * 保存された JSON をレイアウトへ復元する。壊れていても必ず既定配置へフォールバックする。
 * - v2(現行) / v1(旧: lanes のみ)の両方を受け付ける。v1 は sizes を既定値で補う
 * - 未知のブロック ID は捨てる / 重複 ID は最初の 1 つだけ残す / 欠落 ID は既定位置へ補完
 * - sizes の範囲外・NaN はクランプし、壊れた値は既定へ戻す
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

  const candidate = data as { version?: unknown; lanes?: unknown; sizes?: unknown; hidden?: unknown };
  if (candidate.version !== 1 && candidate.version !== 2) return resetEditorLayout();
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

  const hidden: EditorBlockId[] = [];
  if (Array.isArray(candidate.hidden)) {
    for (const item of candidate.hidden) {
      if (isEditorBlockId(item) && isHideableBlock(item) && !hidden.includes(item)) {
        hidden.push(item);
      }
    }
  }

  return { version: 2, lanes, sizes: parseSizes(candidate.sizes), hidden };
}

/** レイアウトを保存用 JSON にする(キー順は固定) */
export function serializeEditorLayout(layout: EditorLayout): string {
  const heights: Partial<Record<EditorBlockId, number | null>> = {};
  for (const id of EDITOR_BLOCK_IDS) {
    const value = layout.sizes.heights[id];
    if (typeof value === "number") heights[id] = clampBlockHeight(value);
  }
  return JSON.stringify({
    version: 2,
    hidden: cloneHidden(layout.hidden),
    lanes: {
      left: [...layout.lanes.left],
      main: [...layout.lanes.main],
      right: [...layout.lanes.right],
    },
    sizes: {
      lanes: {
        left: clampLaneWidth("left", layout.sizes.lanes.left),
        right: clampLaneWidth("right", layout.sizes.lanes.right),
      },
      heights,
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
  const sizes = cloneSizes(layout.sizes);
  const fromLane = LANES.find((lane) => lanes[lane].includes(id));
  if (!fromLane) return { version: 2, lanes, sizes, hidden: cloneHidden(layout.hidden) };

  lanes[fromLane] = lanes[fromLane].filter((item) => item !== id);
  const target = lanes[toLane];
  const rawIndex = Number.isFinite(toIndex) ? Math.trunc(toIndex) : target.length;
  const index = Math.max(0, Math.min(rawIndex, target.length));
  target.splice(index, 0, id);

  return { version: 2, lanes, sizes, hidden: cloneHidden(layout.hidden) };
}

/** レーン幅を変更した新しいレイアウトを返す(範囲内へ丸める) */
export function withLaneWidth(
  layout: EditorLayout,
  side: "left" | "right",
  value: number,
): EditorLayout {
  const sizes = cloneSizes(layout.sizes);
  sizes.lanes[side] = clampLaneWidth(side, value);
  return { version: 2, lanes: cloneLanes(layout.lanes), sizes, hidden: cloneHidden(layout.hidden) };
}

/** ブロック高さを変更した新しいレイアウトを返す。null で「自動」に戻す */
export function withBlockHeight(
  layout: EditorLayout,
  id: EditorBlockId,
  value: number | null,
): EditorLayout {
  const sizes = cloneSizes(layout.sizes);
  if (value === null) delete sizes.heights[id];
  else sizes.heights[id] = clampBlockHeight(value);
  return { version: 2, lanes: cloneLanes(layout.lanes), sizes, hidden: cloneHidden(layout.hidden) };
}
