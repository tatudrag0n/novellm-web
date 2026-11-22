import { describe, expect, it } from "vitest";
import {
  BLOCK_HEIGHT_MAX_PX,
  BLOCK_HEIGHT_MIN_PX,
  DEFAULT_EDITOR_LAYOUT,
  DEFAULT_EDITOR_SIZES,
  EDITOR_LAYOUT_STORAGE_KEY,
  EDITOR_LAYOUT_STORAGE_KEY_V1,
  LANES,
  LANE_MAX_PX,
  LANE_MIN_PX,
  clampBlockHeight,
  clampLaneWidth,
  defaultLaneOf,
  EDITOR_LAYOUT_PRESETS,
  isBlockHidden,
  isEditorBlockId,
  withBlockHidden,
  laneOfBlock,
  moveBlock,
  parseEditorLayout,
  resetEditorLayout,
  serializeEditorLayout,
  withBlockHeight,
  withLaneWidth,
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
    const raw = JSON.stringify({ version: 3, lanes: { left: [], main: ["body"], right: [] } });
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
      version: 2,
      lanes: { left: ["ai"], main: ["body", "toolbar"], right: ["revisions", "outline"] },
    });
    const layout = parseEditorLayout(raw);
    expect(layout).toEqual({
      version: 2,
      lanes: { left: ["ai"], main: ["body", "toolbar"], right: ["revisions", "outline"] },
      sizes: DEFAULT_EDITOR_SIZES,
      hidden: [],
    });
  });
});

describe("serializeEditorLayout", () => {
  it("保存した JSON を復元すると同じレイアウトへ戻る", () => {
    const layout = moveBlock(DEFAULT_EDITOR_LAYOUT, "body", "right", 0);
    expect(parseEditorLayout(serializeEditorLayout(layout))).toEqual(layout);
  });

  it("version とレーン・サイズを含む JSON を返す", () => {
    const parsed = JSON.parse(serializeEditorLayout(DEFAULT_EDITOR_LAYOUT));
    expect(parsed).toEqual({
      version: 2,
      hidden: [],
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
      sizes: { lanes: { left: 256, right: 320 }, heights: {} },
    });
    expect(EDITOR_LAYOUT_STORAGE_KEY).toBe("novellm:works-editor-layout:v2");
    expect(EDITOR_LAYOUT_STORAGE_KEY_V1).toBe("novellm:works-editor-layout:v1");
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

describe("サイズ(レーン幅・ブロック高さ)", () => {
  it("v1 形式から移行すると lanes を引き継ぎ sizes は既定になる", () => {
    const raw = JSON.stringify({
      version: 1,
      lanes: { left: ["ai"], main: ["body", "toolbar"], right: ["revisions", "outline"] },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.version).toBe(2);
    expect(layout.lanes).toEqual({
      left: ["ai"],
      main: ["body", "toolbar"],
      right: ["revisions", "outline"],
    });
    expect(layout.sizes).toEqual(DEFAULT_EDITOR_SIZES);
  });

  it("v2 の sizes を復元できる", () => {
    const raw = JSON.stringify({
      version: 2,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
      sizes: { lanes: { left: 300, right: 400 }, heights: { body: 480, ai: 300 } },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.sizes.lanes).toEqual({ left: 300, right: 400 });
    expect(layout.sizes.heights).toEqual({ body: 480, ai: 300 });
  });

  it("範囲外のレーン幅はクランプする", () => {
    const raw = JSON.stringify({
      version: 2,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
      sizes: { lanes: { left: -50, right: 99999 }, heights: {} },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.sizes.lanes.left).toBe(LANE_MIN_PX);
    expect(layout.sizes.lanes.right).toBe(LANE_MAX_PX.right);
  });

  it("NaN のレーン幅は既定幅へ戻す", () => {
    const raw = JSON.stringify({
      version: 2,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
      sizes: { lanes: { left: Number.NaN, right: "wide" }, heights: {} },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.sizes.lanes).toEqual(DEFAULT_EDITOR_SIZES.lanes);
  });

  it("高さの不正値は捨て、範囲外はクランプする", () => {
    const raw = JSON.stringify({
      version: 2,
      lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
      sizes: {
        lanes: { left: 256, right: 320 },
        heights: { body: 5, ai: 100000, revisions: "auto", outline: null, unknown: 300 },
      },
    });
    const layout = parseEditorLayout(raw);
    expect(layout.sizes.heights).toEqual({
      body: BLOCK_HEIGHT_MIN_PX,
      ai: BLOCK_HEIGHT_MAX_PX,
    });
  });

  it("サイズ付きでも保存して復元すると同じレイアウトへ戻る", () => {
    const layout = withBlockHeight(
      withLaneWidth(DEFAULT_EDITOR_LAYOUT, "right", 411),
      "body",
      321,
    );
    expect(parseEditorLayout(serializeEditorLayout(layout))).toEqual(layout);
    expect(JSON.parse(serializeEditorLayout(layout)).sizes).toEqual({
      lanes: { left: 256, right: 411 },
      heights: { body: 321 },
    });
  });

  it("clampLaneWidth / clampBlockHeight は範囲内へ丸める", () => {
    expect(clampLaneWidth("left", 100)).toBe(LANE_MIN_PX);
    expect(clampLaneWidth("left", 9999)).toBe(LANE_MAX_PX.left);
    expect(clampLaneWidth("right", 9999)).toBe(LANE_MAX_PX.right);
    expect(clampLaneWidth("right", 300.6)).toBe(301);
    expect(clampLaneWidth("left", Number.NaN)).toBe(DEFAULT_EDITOR_SIZES.lanes.left);
    expect(clampBlockHeight(1)).toBe(BLOCK_HEIGHT_MIN_PX);
    expect(clampBlockHeight(99999)).toBe(BLOCK_HEIGHT_MAX_PX);
    expect(clampBlockHeight(240.4)).toBe(240);
    expect(clampBlockHeight(Number.NaN)).toBe(BLOCK_HEIGHT_MIN_PX);
  });

  it("withBlockHeight の null は「自動」に戻す", () => {
    const sized = withBlockHeight(DEFAULT_EDITOR_LAYOUT, "body", 300);
    expect(sized.sizes.heights.body).toBe(300);
    const auto = withBlockHeight(sized, "body", null);
    expect(auto.sizes.heights.body).toBeUndefined();
    expect("body" in auto.sizes.heights).toBe(false);
  });

  it("サイズ変更は元のレイアウトを変更せず、並べ替えでも維持される", () => {
    const sized = withLaneWidth(DEFAULT_EDITOR_LAYOUT, "left", 300);
    expect(DEFAULT_EDITOR_LAYOUT.sizes.lanes.left).toBe(256);
    const moved = moveBlock(sized, "outline", "main", 0);
    expect(moved.sizes.lanes.left).toBe(300);
    expect(moved.lanes.left).toEqual([]);
    // 元のレイアウトの lanes は変わらない
    expect(sized.lanes.left).toEqual(["outline"]);
  });

  it("resetEditorLayout はサイズも既定へ戻す", () => {
    const sized = withBlockHeight(withLaneWidth(DEFAULT_EDITOR_LAYOUT, "right", 500), "ai", 500);
    expect(sized.sizes).not.toEqual(DEFAULT_EDITOR_SIZES);
    expect(resetEditorLayout().sizes).toEqual(DEFAULT_EDITOR_SIZES);

    const reset = resetEditorLayout();
    reset.sizes.lanes.left = 999;
    reset.sizes.heights.body = 200;
    expect(DEFAULT_EDITOR_SIZES.lanes.left).toBe(256);
    expect(DEFAULT_EDITOR_SIZES.heights.body).toBeUndefined();
  });
});
describe("ブロックの非表示とプリセット", () => {
  it("本文以外は隠せて、戻せる", () => {
    const base = resetEditorLayout();
    const hidden = withBlockHidden(base, "outline", true);
    expect(isBlockHidden(hidden, "outline")).toBe(true);
    expect(base.hidden).toEqual([]);
    expect(isBlockHidden(withBlockHidden(hidden, "outline", false), "outline")).toBe(false);
  });

  it("本文は隠せない", () => {
    const layout = withBlockHidden(resetEditorLayout(), "body", true);
    expect(isBlockHidden(layout, "body")).toBe(false);
    expect(layout.hidden).toEqual([]);
  });

  it("hidden は保存・復元で往復し、不正値は捨てられる", () => {
    const layout = withBlockHidden(resetEditorLayout(), "ai", true);
    expect(parseEditorLayout(serializeEditorLayout(layout)).hidden).toEqual(["ai"]);
    const parsed = parseEditorLayout(
      JSON.stringify({
        version: 2,
        lanes: { left: ["outline"], main: ["toolbar", "body"], right: ["revisions", "ai"] },
        hidden: ["body", "outline", "outline", "unknown"],
      }),
    );
    expect(parsed.hidden).toEqual(["outline"]);
  });

  it("プリセットはすべて妥当なレイアウトを返す", () => {
    for (const preset of EDITOR_LAYOUT_PRESETS) {
      const layout = preset.build();
      expect(parseEditorLayout(serializeEditorLayout(layout))).toEqual(layout);
      for (const lane of LANES) {
        for (const id of layout.lanes[lane]) expect(isEditorBlockId(id)).toBe(true);
      }
    }
    const focus = EDITOR_LAYOUT_PRESETS.find((p) => p.id === "focus")!.build();
    expect(focus.hidden).toEqual(expect.arrayContaining(["outline", "revisions", "ai"]));
  });

  it("レーン幅の範囲が広がっている(120〜720/960)", () => {
    expect(clampLaneWidth("left", 100)).toBe(120);
    expect(clampLaneWidth("left", 9999)).toBe(720);
    expect(clampLaneWidth("right", 9999)).toBe(960);
  });
});
