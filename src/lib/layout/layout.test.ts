import { describe, expect, it } from "vitest";
import {
  buildLayoutStyleSheet,
  LAYOUT_CONTAINER_SELECTOR,
  LAYOUT_STYLE_ELEMENT_ID,
  layoutDataAttributes,
} from "./css";
import {
  DEFAULT_LAYOUT,
  LAYOUT_LIMITS,
  LAYOUT_PRESETS,
  LAYOUT_PAGE_SHADOW,
  LAYOUT_VERSION,
  layoutToCssVars,
  normalizeLayout,
  parseLayoutJson,
  serializeLayout,
} from "./types";

describe("normalizeLayout", () => {
  it("未指定・null・配列・文字列は既定値になる", () => {
    expect(normalizeLayout(undefined)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout([])).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout("vertical")).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout(42)).toEqual(DEFAULT_LAYOUT);
  });

  it("既定値の共有参照を返さない", () => {
    const layout = normalizeLayout(undefined);
    layout.fontSize = 30;
    expect(DEFAULT_LAYOUT.fontSize).toBe(17);
  });

  it("部分指定は不足分だけ既定値で補う", () => {
    const layout = normalizeLayout({ direction: "vertical" });
    expect(layout.direction).toBe("vertical");
    expect(layout.fontSize).toBe(DEFAULT_LAYOUT.fontSize);
    expect(layout.columns).toBe(1);
    expect(layout.pageView).toBe(false);
  });

  it("未知のキーは無視する", () => {
    expect(normalizeLayout({ unknown: true, fontSize: 20, foo: "bar" }).fontSize).toBe(20);
  });

  it("direction は horizontal / vertical 以外を既定値へ落とす", () => {
    expect(normalizeLayout({ direction: "vertical" }).direction).toBe("vertical");
    expect(normalizeLayout({ direction: "horizontal" }).direction).toBe("horizontal");
    expect(normalizeLayout({ direction: "VERTICAL" }).direction).toBe("horizontal");
    expect(normalizeLayout({ direction: "縦" }).direction).toBe("horizontal");
  });

  it("fontFamily は serif / sans 以外を既定値へ落とす", () => {
    expect(normalizeLayout({ fontFamily: "sans" }).fontFamily).toBe("sans");
    expect(normalizeLayout({ fontFamily: "serif" }).fontFamily).toBe("serif");
    expect(normalizeLayout({ fontFamily: "gothic" }).fontFamily).toBe("serif");
  });

  it("文字サイズを範囲内へクランプし整数に丸める", () => {
    expect(normalizeLayout({ fontSize: 999 }).fontSize).toBe(LAYOUT_LIMITS.fontSize.max);
    expect(normalizeLayout({ fontSize: 0 }).fontSize).toBe(LAYOUT_LIMITS.fontSize.min);
    expect(normalizeLayout({ fontSize: 17.6 }).fontSize).toBe(18);
    expect(normalizeLayout({ fontSize: -40 }).fontSize).toBe(LAYOUT_LIMITS.fontSize.min);
  });

  it("行間を範囲内へクランプし小数2桁に丸める", () => {
    expect(normalizeLayout({ lineHeight: 0.5 }).lineHeight).toBe(1);
    expect(normalizeLayout({ lineHeight: 9 }).lineHeight).toBe(3.5);
    expect(normalizeLayout({ lineHeight: 2.345 }).lineHeight).toBe(2.35);
  });

  it("字間を範囲内へクランプし小数3桁に丸める", () => {
    expect(normalizeLayout({ letterSpacing: 1 }).letterSpacing).toBe(0.5);
    expect(normalizeLayout({ letterSpacing: -0.2 }).letterSpacing).toBe(0);
    expect(normalizeLayout({ letterSpacing: 0.0123 }).letterSpacing).toBe(0.012);
  });

  it("余白を範囲内へクランプし整数に丸める", () => {
    expect(normalizeLayout({ padding: -10 }).padding).toBe(0);
    expect(normalizeLayout({ padding: 1000 }).padding).toBe(160);
    expect(normalizeLayout({ padding: 32.4 }).padding).toBe(32);
  });

  it("1行の文字数・1ページの行数を範囲内へクランプする", () => {
    expect(normalizeLayout({ charsPerLine: 5 }).charsPerLine).toBe(10);
    expect(normalizeLayout({ charsPerLine: 200 }).charsPerLine).toBe(100);
    expect(normalizeLayout({ linesPerPage: 1 }).linesPerPage).toBe(5);
    expect(normalizeLayout({ linesPerPage: 100 }).linesPerPage).toBe(80);
  });

  it("新しい項目(段落間隔・字下げ・段組間隔・ルビ)も範囲内へクランプする", () => {
    expect(normalizeLayout({ paragraphSpacing: 9 }).paragraphSpacing).toBe(2);
    expect(normalizeLayout({ paragraphSpacing: -1 }).paragraphSpacing).toBe(0);
    expect(normalizeLayout({ indent: 9 }).indent).toBe(2);
    expect(normalizeLayout({ columnGap: 0 }).columnGap).toBe(1);
    expect(normalizeLayout({ columnGap: 99 }).columnGap).toBe(6);
    expect(normalizeLayout({ rubyScale: 0.1 }).rubyScale).toBe(0.3);
    expect(normalizeLayout({ rubyScale: 2 }).rubyScale).toBe(0.8);
  });

  it("fontFamily は round / mono も許可し、それ以外は既定値へ落とす", () => {
    expect(normalizeLayout({ fontFamily: "round" }).fontFamily).toBe("round");
    expect(normalizeLayout({ fontFamily: "mono" }).fontFamily).toBe("mono");
    expect(normalizeLayout({ fontFamily: "unknown" }).fontFamily).toBe(DEFAULT_LAYOUT.fontFamily);
  });

  it("theme は default / paper / sepia / night のみ許可する", () => {
    expect(normalizeLayout({ theme: "sepia" }).theme).toBe("sepia");
    expect(normalizeLayout({ theme: "night" }).theme).toBe("night");
    expect(normalizeLayout({ theme: "rainbow" }).theme).toBe("default");
  });

  it("数値文字列は数値として受け付ける", () => {
    expect(normalizeLayout({ fontSize: "20", charsPerLine: "30" })).toMatchObject({
      fontSize: 20,
      charsPerLine: 30,
    });
  });

  it("数値でない値・NaN・Infinity は既定値へフォールバックする", () => {
    expect(normalizeLayout({ fontSize: "abc" }).fontSize).toBe(DEFAULT_LAYOUT.fontSize);
    expect(normalizeLayout({ fontSize: Number.NaN }).fontSize).toBe(DEFAULT_LAYOUT.fontSize);
    expect(normalizeLayout({ fontSize: Number.POSITIVE_INFINITY }).fontSize).toBe(
      DEFAULT_LAYOUT.fontSize,
    );
    expect(normalizeLayout({ lineHeight: {} }).lineHeight).toBe(DEFAULT_LAYOUT.lineHeight);
  });

  it("columns は 1 / 2 のみ許可する", () => {
    expect(normalizeLayout({ columns: 2 }).columns).toBe(2);
    expect(normalizeLayout({ columns: "2" }).columns).toBe(2);
    expect(normalizeLayout({ columns: 1 }).columns).toBe(1);
    expect(normalizeLayout({ columns: 3 }).columns).toBe(1);
    expect(normalizeLayout({ columns: 0 }).columns).toBe(1);
  });

  it("pageView は真偽値として解釈する", () => {
    expect(normalizeLayout({ pageView: true }).pageView).toBe(true);
    expect(normalizeLayout({ pageView: "true" }).pageView).toBe(true);
    expect(normalizeLayout({ pageView: 1 }).pageView).toBe(true);
    expect(normalizeLayout({ pageView: false }).pageView).toBe(false);
    expect(normalizeLayout({ pageView: "false" }).pageView).toBe(false);
    expect(normalizeLayout({ pageView: 0 }).pageView).toBe(false);
  });

  it("正規化は冪等", () => {
    const once = normalizeLayout({ direction: "vertical", fontSize: 999, columns: 2 });
    expect(normalizeLayout(once)).toEqual(once);
  });
});

describe("layoutToCssVars", () => {
  it("既定値を CSS カスタムプロパティへ変換する", () => {
    const vars = layoutToCssVars(DEFAULT_LAYOUT);
    expect(vars["--novel-font-size"]).toBe("17px");
    expect(vars["--novel-line-height"]).toBe("2.1");
    expect(vars["--novel-letter-spacing"]).toBe("0em");
    expect(vars["--novel-padding"]).toBe("32px");
    expect(vars["--novel-columns"]).toBe("1");
    expect(vars["--novel-column-gap"]).toBe("0em");
    expect(vars["--novel-chars-per-line"]).toBe("40");
    expect(vars["--novel-lines-per-page"]).toBe("26");
    expect(vars["--novel-writing-mode"]).toBe("horizontal-tb");
    expect(vars["--novel-ruby-position"]).toBe("over");
    expect(vars["--novel-page-shadow"]).toBe("none");
  });

  it("キーはすべて --novel- 接頭辞で、値は文字列", () => {
    const vars = layoutToCssVars(normalizeLayout({ direction: "vertical" }));
    for (const [key, value] of Object.entries(vars)) {
      expect(key.startsWith("--novel-")).toBe(true);
      expect(typeof value).toBe("string");
    }
  });

  it("縦書きは writing-mode と ruby-position が縦組み向けになる", () => {
    const vars = layoutToCssVars(normalizeLayout({ direction: "vertical" }));
    expect(vars["--novel-writing-mode"]).toBe("vertical-rl");
    expect(vars["--novel-ruby-position"]).toBe("over right");
  });

  it("2段組は column-gap を空ける", () => {
    expect(layoutToCssVars(normalizeLayout({ columns: 2 }))["--novel-column-gap"]).toBe("2.5em");
  });

  it("ページビュー時だけ影を入れる", () => {
    expect(layoutToCssVars(normalizeLayout({ pageView: true }))["--novel-page-shadow"]).toBe(
      LAYOUT_PAGE_SHADOW,
    );
  });

  it("フォント種別がフォントスタックへ反映される", () => {
    expect(layoutToCssVars(DEFAULT_LAYOUT)["--novel-font-family"]).toContain("Mincho");
    expect(layoutToCssVars(normalizeLayout({ fontFamily: "sans" }))["--novel-font-family"]).toContain(
      "Gothic",
    );
  });

  it("壊れた値でも正規化してから変換する", () => {
    const vars = layoutToCssVars({ ...DEFAULT_LAYOUT, fontSize: 999 });
    expect(vars["--novel-font-size"]).toBe("40px");
  });
});

describe("buildLayoutStyleSheet", () => {
  it("セレクタと変数宣言を含む CSS を生成する", () => {
    const css = buildLayoutStyleSheet(DEFAULT_LAYOUT);
    expect(css.startsWith(`${LAYOUT_CONTAINER_SELECTOR} {`)).toBe(true);
    expect(css).toContain("  --novel-font-size: 17px;");
    expect(css.trimEnd().endsWith("}")).toBe(true);
  });

  it("セレクタを差し替えられる", () => {
    expect(buildLayoutStyleSheet(DEFAULT_LAYOUT, ".preview")).toContain(".preview {");
  });

  it("style 要素の id が固定されている(重複検出用)", () => {
    expect(LAYOUT_STYLE_ELEMENT_ID).toBe("novel-layout-style");
  });
});

describe("layoutDataAttributes", () => {
  it("既定では横書き・1段・ページビュー無しを示す", () => {
    expect(layoutDataAttributes(DEFAULT_LAYOUT)).toEqual({
      "data-layout": "custom",
      "data-direction": "horizontal",
      "data-font": "serif",
      "data-columns": "1",
      "data-layout-theme": "default",
      "data-page-view": "false",
    });
  });

  it("縦書き・2段・ページビューを属性へ反映する", () => {
    const attrs = layoutDataAttributes(
      normalizeLayout({ direction: "vertical", columns: 2, pageView: true, fontFamily: "sans" }),
    );
    expect(attrs["data-direction"]).toBe("vertical");
    expect(attrs["data-columns"]).toBe("2");
    expect(attrs["data-page-view"]).toBe("true");
    expect(attrs["data-font"]).toBe("sans");
  });
});

describe("serializeLayout / parseLayoutJson", () => {
  it("保存した JSON を読み戻すと元のレイアウトになる", () => {
    const layout = normalizeLayout({
      direction: "vertical",
      fontFamily: "sans",
      fontSize: 21,
      lineHeight: 2.4,
      letterSpacing: 0.05,
      padding: 48,
      columns: 2,
      charsPerLine: 34,
      linesPerPage: 18,
      pageView: true,
    });
    expect(parseLayoutJson(serializeLayout(layout))).toEqual(layout);
  });

  it("バージョンを埋め込む", () => {
    expect(JSON.parse(serializeLayout(DEFAULT_LAYOUT))).toMatchObject({ version: LAYOUT_VERSION });
  });

  it("保存値も正規化してから書き出す", () => {
    expect(JSON.parse(serializeLayout({ ...DEFAULT_LAYOUT, fontSize: 999 })).fontSize).toBe(40);
  });

  it("空・null・壊れた JSON は既定値になる", () => {
    expect(parseLayoutJson(null)).toEqual(DEFAULT_LAYOUT);
    expect(parseLayoutJson(undefined)).toEqual(DEFAULT_LAYOUT);
    expect(parseLayoutJson("")).toEqual(DEFAULT_LAYOUT);
    expect(parseLayoutJson("{壊れた")).toEqual(DEFAULT_LAYOUT);
    expect(parseLayoutJson("[]")).toEqual(DEFAULT_LAYOUT);
  });

  it("部分的に壊れた保存値は範囲クランプして読む", () => {
    expect(parseLayoutJson(JSON.stringify({ direction: "vertical", fontSize: 999 }))).toMatchObject(
      { direction: "vertical", fontSize: 40 },
    );
  });
});

describe("追加した組版項目とプリセット", () => {
  it("段落間隔・字下げ・ルビ・テーマ色が CSS 変数になる", () => {
    const vars = layoutToCssVars({
      ...DEFAULT_LAYOUT,
      paragraphSpacing: 0.8,
      indent: 1,
      rubyScale: 0.5,
      theme: "sepia",
      columns: 2,
      columnGap: 3,
    });
    expect(vars["--novel-paragraph-spacing"]).toBe("0.8em");
    expect(vars["--novel-indent"]).toBe("1em");
    expect(vars["--novel-ruby-scale"]).toBe("0.5");
    expect(vars["--novel-bg"]).toBe("#f1e6cb");
    expect(vars["--novel-fg"]).toBe("#433422");
    expect(vars["--novel-column-gap"]).toBe("3em");
  });

  it("プリセットはすべて正規化しても値が変わらない(範囲内)", () => {
    for (const preset of LAYOUT_PRESETS) {
      const applied = normalizeLayout({ ...DEFAULT_LAYOUT, ...preset.patch });
      expect(normalizeLayout(applied)).toEqual(applied);
    }
  });

  it("テーマ属性が data-layout-theme に出る", () => {
    expect(layoutDataAttributes({ ...DEFAULT_LAYOUT, theme: "night" })["data-layout-theme"]).toBe(
      "night",
    );
  });
});
