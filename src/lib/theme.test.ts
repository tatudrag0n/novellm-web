import { describe, expect, it } from "vitest";
import {
  FONT_STORAGE_KEY,
  getThemeBootstrapScript,
  parseFontValue,
  parseThemeValue,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
} from "./theme";

describe("parseThemeValue", () => {
  it("着せ替えプリセットを許可する", () => {
    for (const preset of THEME_PRESETS) {
      expect(parseThemeValue(preset.value)).toBe(preset.value);
    }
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
  it("ゴシック/明朝/丸ゴシックのみを許可する", () => {
    expect(parseFontValue("gothic")).toBe("gothic");
    expect(parseFontValue("mincho")).toBe("mincho");
    expect(parseFontValue("maru")).toBe("maru");
    expect(parseFontValue("serif")).toBeNull();
    expect(parseFontValue(null)).toBeNull();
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
    // 全プリセットが許可リストに入っている
    for (const preset of THEME_PRESETS) {
      expect(script).toContain(`"${preset.value}"`);
    }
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
