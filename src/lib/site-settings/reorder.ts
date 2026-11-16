/**
 * サイトレイアウト管理画面のための並べ替え・表示切替ユーティリティ。
 *
 * すべて「元の配列を変更しない」「範囲外の index でも壊れない」ことを保証する。
 * UI 側では index ではなく key で項目を指すことが多いため、key 指定の移動も用意する。
 */

const clamp = (value: number, max: number): number =>
  value < 0 ? 0 : value > max ? max : value;

const isIndex = (length: number, index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < length;

/** 0 件でも安全に使える浅いコピー */
const copy = <T>(items: readonly T[]): T[] => [...items];

/**
 * `from` 番目の要素を `to` 番目へ移動した新しい配列を返す。
 * `to` は「移動後の配列での位置」で、範囲外は両端に丸める。
 */
export function moveTo<T>(items: readonly T[], from: number, to: number): T[] {
  const next = copy(items);
  if (next.length === 0) return next;
  if (!isIndex(next.length, from) || !Number.isInteger(to)) return next;

  const target = clamp(to, next.length - 1);
  if (target === from) return next;

  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

/** `index` 番目の要素を `delta` 個ぶん移動する(1 個ずつの ←→ 操作向け) */
export function moveBy<T>(
  items: readonly T[],
  index: number,
  delta: number,
): T[] {
  if (!isIndex(items.length, index) || !Number.isInteger(delta)) {
    return copy(items);
  }
  const target = index + delta;
  if (!isIndex(items.length, target)) return copy(items);
  return moveTo(items, index, target);
}

/** `index` 番目の表示フラグだけを差し替えた新しい配列を返す */
export function setVisible<T extends { visible: boolean }>(
  items: readonly T[],
  index: number,
  visible: boolean,
): T[] {
  const next = copy(items);
  if (!isIndex(next.length, index)) return next;
  next[index] = { ...next[index], visible };
  return next;
}

/**
 * 表示中(visible=true)の並びだけを `fromSlot` → `toSlot` へ入れ替える。
 * 非表示項目の絶対位置はそのまま維持し、表示中の重なり順だけを変える。
 */
export function moveVisibleTo<T extends { visible: boolean }>(
  items: readonly T[],
  fromSlot: number,
  toSlot: number,
): T[] {
  const next = copy(items);
  const visible: T[] = [];
  next.forEach((item) => {
    if (item.visible) visible.push(item);
  });
  if (visible.length === 0) return next;
  if (!isIndex(visible.length, fromSlot) || !Number.isInteger(toSlot)) {
    return next;
  }

  const target = clamp(toSlot, visible.length - 1);
  if (target === fromSlot) return next;

  const reordered = moveTo(visible, fromSlot, target);
  let cursor = 0;
  for (let i = 0; i < next.length; i += 1) {
    if (next[i].visible) {
      next[i] = reordered[cursor];
      cursor += 1;
    }
  }
  return next;
}

/**
 * key 指定でドラッグ&ドロップを反映する。
 * `toKey` の位置(表示中リストでの並び)へ移動し、`toKey` が null なら末尾へ。
 * `show` を true にすると非表示項目を表示状態に戻してから移動する。
 */
export function moveItemToKey<T extends { key: string; visible: boolean }>(
  items: readonly T[],
  fromKey: string,
  toKey: string | null,
  options: { show?: boolean } = {},
): T[] {
  const fromIndex = items.findIndex((item) => item.key === fromKey);
  if (fromIndex < 0) return copy(items);

  const base = options.show ? setVisible(items, fromIndex, true) : copy(items);
  const visible = base.filter((item) => item.visible);
  const fromSlot = visible.findIndex((item) => item.key === fromKey);
  if (fromSlot < 0) return base;

  const toSlot =
    toKey === null
      ? visible.length - 1
      : visible.findIndex((item) => item.key === toKey);
  if (toSlot < 0) return base;

  return moveVisibleTo(base, fromSlot, toSlot);
}
