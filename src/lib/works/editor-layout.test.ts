import { describe, expect, it } from "vitest";
import {
  DEFAULT_EDITOR_LAYOUT,
  EDITOR_LAYOUT_STORAGE_KEY,
  LANES,
  defaultLaneOf,
  laneOfBlock,
  moveBlock,
  parseEditorLayout,
  resetEditorLayout,
  serializeEditorLayout,
  type EditorLayout,
} from "./editor-layout";

/** どのブロックも 1 回だけ現れることを確認する */
function expectAllBlocksOnce(layout: EditorLayout): void {
  const all = LANES.flatMap((lane) => layout.lanes[lane]);
  expect(all).toHaveLength(5);
  expect(new Set(all).size).toBe(5);
}

describe("parseEditorLayout", () => {
  it("null / 空文字は既定配置を返す", () => {
    expect(parseEditorLayout(null)).toEqual(DEFAULT_EDITOR_LAYOUT);
    expect(parseEditorLayout("")).toEqual(DEFAULT_EDITOR_LAYOUT);
    expect(DEFAULT_EDITOR_LAYOUT.lanes).toEqual({
      left: ["outline"],
      main: ["toolbar", "body"],
      right: ["revisions", "ai"],
    });
  });

  it("壊れた JSON は既定配置へフォールバックする", () => {
    expect(parseEditorLayout("{壊れた")).toEqual(DEFAULT_EDITOR_LAYOUT);
    expect(parseEditorLayout("[1,2,3]")).toEqual(DEFAULT_EDITOR_LAYOUT);
    expect(parseEditorLayout("null")).toEqual(DEFAULT_EDITOR_LAYOUT);
  });

  it("version が違うものは既定配置へフォールバックする", () => {
    const raw = JSON.stringify({ version: 2, lanes: { left: [], main: ["body"], right: [] } });
    expect(parseEditorLayout(raw)).toEqual(DEFAULT_EDITOR_LAYOUT);
  });

  it("未知のブロック ID は捨て、欠落分は既定位置に補完する", () => {
    const raw = JSON.stringify({
      version: 1,
      lanes: { left: ["unknown", "outline"], main: ["body"], right: [] },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.lanes.left).toEqual(["outline"]);
    expect(layout.lanes.main).toEqual(["toolbar", "body"]);
    expect(layout.lanes.right).toEqual(["revisions", "ai"]);
    expectAllBlocksOnce(layout);
  });

  it("重複したブロック ID は最初の 1 つだけ残す", () => {
    const raw = JSON.stringify({
      version: 1,
      lanes: {
        left: ["outline", "outline"],
        main: ["toolbar", "body"],
        right: ["ai", "revisions", "body"],
      },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.lanes.left).toEqual(["outline"]);
    expect(layout.lanes.right).toEqual(["ai", "revisions"]);
    expectAllBlocksOnce(layout);
  });

  it("配列でないレーンは無視して欠落を補完する", () => {
    const raw = JSON.stringify({ version: 1, lanes: { left: "outline", main: ["body"] } });
    const layout = parseEditorLayout(raw);
    expect(layout.lanes.left).toEqual(["outline"]);
    expect(layout.lanes.main).toEqual(["toolbar", "body"]);
    expect(layout.lanes.right).toEqual(["revisions", "ai"]);
    expectAllBlocksOnce(layout);
  });

  it("利用者が並べ替えた順序を保つ", () => {
    const raw = JSON.stringify({
      version: 1,
      lanes: { left: ["ai"], main: ["body", "toolbar"], right: ["revisions", "outline"] },
    });
    const layout = parseEditorLayout(raw);
    expect(layout).toEqual({
      version: 1,
      lanes: { left: ["ai"], main: ["body", "toolbar"], right: ["revisions", "outline"] },
    });
  });
});

describe("serializeEditorLayout", () => {
  it("保存した JSON を復元すると同じレイアウトへ戻る", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "body", "right", 0);
    expect(parseEditorLayout(serializeEditorLayout(layout))).toEqual(layout);
  });

  it("version とレーンだけを含む JSON を返す", () => {
    const parsed = JSON.parse(serializeEditorLayout(DEFAULT_EDITOR_LAYOUT));
    expect(parsed).toEqual({
      version: 1,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
    });
    expect(EDITOR_LAYOUT_STORAGE_KEY).toBe("novellm:works-editor-layout:v1");
  });
});

describe("moveBlock", () => {
  it("同じレーン内で前へ動かせる", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "body", "main", 0);
    expect(layout.lanes.main).toEqual(["body", "toolbar"]);
    expect(layout.lanes.left).toEqual(["outline"]);
  });

  it("別レーンへ移動できる(元レーンからは消える)", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "outline", "main", 1);
    expect(layout.lanes.left).toEqual([]);
    expect(layout.lanes.main).toEqual(["toolbar", "outline", "body"]);
    expectAllBlocksOnce(layout);
  });

  it("レーンの途中へ挿入できる", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "ai", "left", 1);
    expect(layout.lanes.left).toEqual(["outline", "ai"]);
    expect(layout.lanes.right).toEqual(["revisions"]);
  });

  it("空になったレーンへ移動できる", () => {
    const emptied = moveBlock(DEFAULT_EDITOR_LAYOUT, "outline", "main", 0);
    expect(emptied.lanes.left).toEqual([]);
    const layout = moveBlock(emptied, "ai", "left", 0);
    expect(layout.lanes.left).toEqual(["ai"]);
    expect(layout.lanes.main).toEqual(["outline", "toolbar", "body"]);
    expect(layout.lanes.right).toEqual(["revisions"]);
  });

  it("範囲外の index は端へ丸める", () => {
    expect(moveBlock(DEFAULT_EDITOR_LAYOUT, "toolbar", "right", 99).lanes.right).toEqual([
      "revisions",
      "ai",
      "toolbar",
    ]);
    expect(moveBlock(DEFAULT_EDITOR_LAYOUT, "toolbar", "right", -5).lanes.right).toEqual([
      "toolbar",
      "revisions",
      "ai",
    ]);
    expect(moveBlock(DEFAULT_EDITOR_LAYOUT, "toolbar", "right", Number.NaN).lanes.right).toEqual([
      "revisions",
      "ai",
      "toolbar",
    ]);
  });

  it("未知のブロック ID では何も変わらない", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "toolbar", "right", 0);
    const unchanged = moveBlock(layout, "nope" as never, "left", 0);
    expect(unchanged).toEqual(layout);
    expect(unchanged).not.toBe(layout);
  });

  it("元のレイアウトを変更しない", () => {
    const before = serializeEditorLayout(DEFAULT_EDITOR_LAYOUT);
    moveBlock(DEFAULT_EDITOR_LAYOUT, "body", "right", 0);
    expect(serializeEditorLayout(DEFAULT_EDITOR_LAYOUT)).toBe(before);
  });
});

describe("resetEditorLayout / 補助関数", () => {
  it("既定配置の複製を返し、変更しても既定は壊れない", () => {
    const layout = resetEditorLayout();
    expect(layout).toEqual(DEFAULT_EDITOR_LAYOUT);
    layout.lanes.left.push("toolbar");
    expect(DEFAULT_EDITOR_LAYOUT.lanes.left).toEqual(["outline"]);
  });

  it("ブロックの所属レーンを返す", () => {
    expect(defaultLaneOf("outline")).toBe("left");
    expect(defaultLaneOf("body")).toBe("main");
    expect(defaultLaneOf("revisions")).toBe("right");
    expect(laneOfBlock(DEFAULT_EDITOR_LAYOUT, "ai")).toBe("right");
    expect(laneOfBlock(DEFAULT_EDITOR_LAYOUT, "nope" as never)).toBeNull();
  });
});
