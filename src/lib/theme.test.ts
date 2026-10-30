import { describe, expect, it } from "vitest";
import { getThemeBootstrapScript, parseThemeValue, THEME_STORAGE_KEY } from "./theme";

describe("parseThemeValue", () => {
  it("light/dark のみを許可する", () => {
    expect(parseThemeValue("light")).toBe("light");
    expect(parseThemeValue("dark")).toBe("dark");
    expect(parseThemeValue("system")).toBeNull();
    expect(parseThemeValue("")).toBeNull();
    expect(parseThemeValue(null)).toBeNull();
    expect(parseThemeValue(undefined)).toBeNull();
  });
});

describe("getThemeBootstrapScript", () => {
  it("保存キーを使った復元スクリプトを返す", () => {
    const script = getThemeBootstrapScript();
    expect(script).toContain(THEME_STORAGE_KEY);
    expect(script).toContain("localStorage.getItem");
    expect(script).toContain('setAttribute("data-theme",t)');
    expect(script).toContain('t==="light"||t==="dark"');
  });
});
