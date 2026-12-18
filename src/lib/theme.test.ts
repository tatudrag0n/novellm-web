import { describe, expect, it } from "vitest";
import {
  FONT_OPTIONS,
  FONT_STORAGE_KEY,
  getThemeBootstrapScript,
  parseFontValue,
  parseThemeValue,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  webFontCssUrl,
} from "./theme";

describe("parseThemeValue", () => {
  it("着せ替えプリセットを許可する", () => {
    for (const preset of THEME_PRESETS) {
      expect(parseThemeValue(preset.value)).toBe(preset.value);
    }
  });

  it("猫・海テーマを許可する", () => {
    expect(parseThemeValue("neko")).toBe("neko");
    expect(parseThemeValue("umi")).toBe("umi");
    const script = getThemeBootstrapScript();
    expect(script).toContain('"neko"');
    expect(script).toContain('"umi"');
    expect(script).toContain('"neko":"#fff6ea"');
    expect(script).toContain('"umi":"#eaf6f5"');
  });

  it("装丁テーマを許可し、限定テーマではない", () => {
    expect(parseThemeValue("soutei")).toBe("soutei");
    // ベータテスターでなくても許可リストと背景色対応表に入る
    const script = getThemeBootstrapScript("system");
    expect(script).toContain('"soutei"');
    expect(script).toContain('"soutei":"#f2f2ef"');
    expect(script).toContain('"soutei":"light"');
  });

  it("旧値 light/dark を紙色/夜空へ読み替える", () => {
    expect(parseThemeValue("light")).toBe("paper");
    expect(parseThemeValue("dark")).toBe("yozora");
  });

  it("未知の値は null にする", () => {
    expect(parseThemeValue("system")).toBeNull();
    expect(parseThemeValue("neon")).toBeNull();
    expect(parseThemeValue("")).toBeNull();
    expect(parseThemeValue(null)).toBeNull();
    expect(parseThemeValue(undefined)).toBeNull();
  });
});

describe("parseFontValue", () => {
  it("端末フォント3種と Web フォント4種を許可する", () => {
    expect(parseFontValue("gothic")).toBe("gothic");
    expect(parseFontValue("mincho")).toBe("mincho");
    expect(parseFontValue("maru")).toBe("maru");
    expect(parseFontValue("zen-kaku")).toBe("zen-kaku");
    expect(parseFontValue("hina-mincho")).toBe("hina-mincho");
    expect(parseFontValue("zen-maru")).toBe("zen-maru");
    expect(parseFontValue("kiwi-maru")).toBe("kiwi-maru");
    expect(parseFontValue("serif")).toBeNull();
    expect(parseFontValue(null)).toBeNull();
  });

  it("Web フォントだけ Google Fonts の CSS URL を持つ", () => {
    for (const option of FONT_OPTIONS) {
      const url = webFontCssUrl(option.value);
      if (option.group === "web") {
        expect(url).toContain("https://fonts.googleapis.com/css2?family=");
        expect(url).toContain("display=swap");
      } else {
        expect(url).toBeNull();
      }
    }
  });

  it("bootstrap は Web フォント選択時にその CSS だけを差し込む", () => {
    const script = getThemeBootstrapScript();
    for (const option of FONT_OPTIONS) {
      expect(script).toContain(`"${option.value}"`);
      if (option.cssUrl) expect(script).toContain(option.cssUrl);
    }
    expect(script).toContain("data-novellm-webfont");
    expect(script).toContain("https://fonts.gstatic.com");
  });
});

describe("getThemeBootstrapScript", () => {
  it("テーマとフォントの保存キーを使った復元スクリプトを返す", () => {
    const script = getThemeBootstrapScript();
    expect(script).toContain(THEME_STORAGE_KEY);
    expect(script).toContain(FONT_STORAGE_KEY);
    expect(script).toContain("localStorage.getItem");
    expect(script).toContain('setAttribute("data-theme",t)');
    expect(script).toContain('setAttribute("data-font",f)');
    // 旧保存値の読み替え
    expect(script).toContain('t==="light")t="paper"');
    expect(script).toContain('t==="dark")t="yozora"');
    // 限定テーマ以外の全プリセットが許可リストに入っている
    for (const preset of THEME_PRESETS) {
      if (preset.value === "beta") continue;
      expect(script).toContain(`"${preset.value}"`);
    }
  });

  it("ベータテスター限定テーマは対象外では許可リストに入らない", () => {
    const script = getThemeBootstrapScript("system");
    expect(script).not.toContain('"beta"');
    expect(script).toContain('setAttribute("data-beta-tester","0")');
    // サイト既定に限定テーマが入っていても対象外では紙色へ倒す
    expect(getThemeBootstrapScript("beta" as never)).toContain(
      'setAttribute("data-theme","paper")',
    );
  });

  it("ベータテスターには限定テーマも許可する", () => {
    const script = getThemeBootstrapScript("system", { betaTester: true });
    expect(script).toContain('"beta"');
    expect(script).toContain('setAttribute("data-beta-tester","1")');
    // 背景色・color-scheme の対応表にも入っている
    expect(script).toContain('"beta":"#12102b"');
    expect(script).toContain('"beta":"dark"');
  });

  it("サイト既定テーマをフォールバックとして埋め込む", () => {
    expect(getThemeBootstrapScript("light")).toContain(
      'setAttribute("data-theme","paper")',
    );
    expect(getThemeBootstrapScript("dark")).toContain(
      'setAttribute("data-theme","yozora")',
    );
    expect(getThemeBootstrapScript("sakura")).toContain(
      'setAttribute("data-theme","sakura")',
    );
    // system はフォールバックなし（CSS 既定の紙色に任せる）
    expect(getThemeBootstrapScript("system")).not.toContain(
      'setAttribute("data-theme","',
    );
  });
});
