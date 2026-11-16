import { describe, expect, it } from "vitest";
import {
  moveBy,
  moveItemToKey,
  moveTo,
  moveVisibleTo,
  setVisible,
} from "./reorder";

type Item = { key: string; visible: boolean };

const keysOf = (items: readonly Item[]): string[] => items.map((item) => item.key);

const item = (key: string, visible = true): Item => ({ key, visible });

const sample = (): Item[] => [item("a"), item("b"), item("c"), item("d")];

describe("moveTo", () => {
  it("先頭を末尾へ移動できる", () => {
    expect(keysOf(moveTo(sample(), 0, 3))).toEqual(["b", "c", "d", "a"]);
  });

  it("末尾を先頭へ移動できる", () => {
    expect(keysOf(moveTo(sample(), 3, 0))).toEqual(["d", "a", "b", "c"]);
  });

  it("後ろ方向・前方向のどちらでも指定位置に収まる", () => {
    expect(keysOf(moveTo(sample(), 0, 2))).toEqual(["b", "c", "a", "d"]);
    expect(keysOf(moveTo(sample(), 3, 1))).toEqual(["a", "d", "b", "c"]);
  });

  it("範囲外の index では何も変えず、元配列も変更しない", () => {
    const original = sample();
    const snapshot = keysOf(original);
    expect(keysOf(moveTo(original, -1, 2))).toEqual(snapshot);
    expect(keysOf(moveTo(original, 4, 0))).toEqual(snapshot);
    expect(keysOf(moveTo(original, 0, 99))).toEqual(["b", "c", "d", "a"]);
    expect(keysOf(original)).toEqual(snapshot);
    expect(moveTo(original, 0, 1)).not.toBe(original);
  });

  it("同一位置への移動・空配列でも壊れない", () => {
    const original = sample();
    expect(keysOf(moveTo(original, 2, 2))).toEqual(keysOf(original));
    expect(moveTo([], 0, 1)).toEqual([]);
  });

  it("要素の重複・欠落が発生しない", () => {
    const moved = moveTo(sample(), 1, 3);
    expect(moved).toHaveLength(4);
    expect(new Set(keysOf(moved)).size).toBe(4);
  });
});

describe("moveBy", () => {
  it("1 個ずつ左右へ移動できる", () => {
    expect(keysOf(moveBy(sample(), 1, 1))).toEqual(["a", "c", "b", "d"]);
    expect(keysOf(moveBy(sample(), 1, -1))).toEqual(["b", "a", "c", "d"]);
  });

  it("端を越える移動では変化せず、元配列も変更しない", () => {
    const original = sample();
    const snapshot = keysOf(original);
    expect(keysOf(moveBy(original, 0, -1))).toEqual(snapshot);
    expect(keysOf(moveBy(original, 3, 1))).toEqual(snapshot);
    expect(keysOf(moveBy(original, 9, 1))).toEqual(snapshot);
    expect(moveBy([], 0, 1)).toEqual([]);
  });
});

describe("setVisible", () => {
  it("指定項目の表示フラグだけを差し替える", () => {
    const next = setVisible([item("a"), item("b")], 1, false);
    expect(next.map((entry) => entry.visible)).toEqual([true, false]);
    expect(next[1]).not.toBe(undefined);
  });

  it("範囲外の index では内容を変えず、元配列も変更しない", () => {
    const original = [item("a"), item("b")];
    expect(setVisible(original, -1, false)).toEqual(original);
    expect(setVisible(original, 2, false)).toEqual(original);
    expect(original[0].visible).toBe(true);
    expect(setVisible(original, 0, true)).not.toBe(original);
  });
});

describe("moveVisibleTo", () => {
  it("表示中の並びだけを入れ替え、非表示項目の位置は維持する", () => {
    const items = [item("a"), item("b", false), item("c"), item("d")];
    const moved = moveVisibleTo(items, 0, 2);
    expect(keysOf(moved)).toEqual(["c", "b", "d", "a"]);
    expect(moved[1]).toEqual({ key: "b", visible: false });
  });

  it("表示中の項目が 1 件以下・範囲外では変化しない", () => {
    const items = [item("a"), item("b", false)];
    expect(keysOf(moveVisibleTo(items, 0, 0))).toEqual(["a", "b"]);
    expect(keysOf(moveVisibleTo(items, 1, 0))).toEqual(["a", "b"]);
    expect(moveVisibleTo([], 0, 0)).toEqual([]);
  });
});

describe("moveItemToKey", () => {
  it("key 指定で並べ替えられる", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(keysOf(moveItemToKey(items, "c", "a"))).toEqual(["c", "a", "b"]);
  });

  it("toKey が null なら表示中の末尾へ移動する", () => {
    const items = [item("a"), item("b", false), item("c")];
    const moved = moveItemToKey(items, "a", null);
    expect(keysOf(moved)).toEqual(["c", "b", "a"]);
    expect(moved.filter((entry) => entry.visible).map((entry) => entry.key)).toEqual(
      ["c", "a"],
    );
  });

  it("show 指定で非表示項目を表示に戻してから移動する", () => {
    const items = [item("a"), item("b", false), item("c")];
    const moved = moveItemToKey(items, "b", "a", { show: true });
    expect(keysOf(moved)).toEqual(["b", "a", "c"]);
    expect(moved.every((entry) => entry.visible)).toBe(true);
  });

  it("未知の key では内容を変えない", () => {
    const items = [item("a"), item("b")];
    expect(keysOf(moveItemToKey(items, "zzz", "a"))).toEqual(["a", "b"]);
    expect(keysOf(moveItemToKey(items, "a", "zzz"))).toEqual(["a", "b"]);
  });
});
