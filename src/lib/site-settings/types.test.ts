import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_SETTINGS,
  DEFAULT_WORK_TABS,
  HEADER_NAV_HREF,
  normalizeSiteSettings,
  SITE_LABEL_MAX,
  siteSettingsSchema,
  visibleHeaderNav,
  visibleWorkTabs,
  WORK_TAB_PATH,
  type SiteSettings,
} from "./types";

describe("normalizeSiteSettings", () => {
  it("null / undefined / 空オブジェクトでも既定値になる", () => {
    expect(normalizeSiteSettings(null)).toEqual(DEFAULT_SITE_SETTINGS);
    expect(normalizeSiteSettings(undefined)).toEqual(DEFAULT_SITE_SETTINGS);
    expect(normalizeSiteSettings({})).toEqual(DEFAULT_SITE_SETTINGS);
  });

  it("未知の key を捨て、重複は 1 件にまとめる(後勝ち)", () => {
    const result = normalizeSiteSettings({
      headerNav: [
        { key: "works", label: "作品", visible: true },
        { key: "unknown-nav", label: "謎", visible: true },
        { key: "works", label: "作品2", visible: false },
      ],
      workTabs: [
        { key: "body", label: "本文", visible: true },
        { key: "body", label: "本文(重複)", visible: true },
      ],
    });

    expect(result.headerNav.map((item) => item.key)).toEqual(["works", "explore", "ai", "billing", "security"]);
    const works = result.headerNav.filter((item) => item.key === "works");
    expect(works).toHaveLength(1);
    expect(works[0]?.label).toBe("作品2");
    expect(works[0]?.visible).toBe(false);
    expect(result.workTabs.filter((tab) => tab.key === "body")).toHaveLength(1);
  });

  it("欠落した項目は既定で補完し、並びは入力順のあと既定順になる", () => {
    const result = normalizeSiteSettings({
      workTabs: [{ key: "cover", label: "表紙", visible: true }],
    });
    expect(result.workTabs.map((tab) => tab.key)).toEqual([
      "cover",
      "body",
      "chat",
      "characters",
      "world",
      "expressions",
      "settings",
      "ruby",
    ]);
    expect(result.headerNav.map((item) => item.key)).toEqual(["works", "explore", "ai", "billing", "security"]);
  });

  it("ラベルは trim し、24 文字を超えた分は切り詰める", () => {
    const longLabel = "あ".repeat(SITE_LABEL_MAX + 10);
    const result = normalizeSiteSettings({
      headerNav: [{ key: "works", label: `  ${longLabel}  `, visible: true }],
    });
    expect(result.headerNav[0]?.label).toBe("あ".repeat(SITE_LABEL_MAX));
    expect(result.headerNav[0]?.label).toHaveLength(SITE_LABEL_MAX);
  });

  it("ラベルが空文字なら既定のラベルへ戻す", () => {
    const result = normalizeSiteSettings({
      workTabs: [{ key: "body", label: "   ", visible: true }],
    });
    expect(result.workTabs.find((tab) => tab.key === "body")?.label).toBe("本文");
  });

  it("siteName が空・空白だけなら既定値、長すぎれば 24 文字に丸める", () => {
    expect(normalizeSiteSettings({ siteName: "" }).siteName).toBe(DEFAULT_SITE_SETTINGS.siteName);
    expect(normalizeSiteSettings({ siteName: "   " }).siteName).toBe(DEFAULT_SITE_SETTINGS.siteName);
    expect(normalizeSiteSettings({ siteName: "  書庫  " }).siteName).toBe("書庫");
    expect(normalizeSiteSettings({ siteName: "あ".repeat(40) }).siteName).toHaveLength(SITE_LABEL_MAX);
  });

  it("themeDefault が不正なら紙色にフォールバックし、旧値は読み替える", () => {
    expect(normalizeSiteSettings({ themeDefault: "neon" }).themeDefault).toBe("paper");
    expect(normalizeSiteSettings({ themeDefault: "dark" }).themeDefault).toBe("yozora");
    expect(normalizeSiteSettings({ themeDefault: "light" }).themeDefault).toBe("paper");
    expect(normalizeSiteSettings({ themeDefault: "sakura" }).themeDefault).toBe("sakura");
    expect(normalizeSiteSettings({ themeDefault: "system" }).themeDefault).toBe("system");
  });

  it("version は常に現行値で、schema を通る形になる", () => {
    const result = normalizeSiteSettings({ version: 99, siteName: "Novellm" });
    expect(result.version).toBe(DEFAULT_SITE_SETTINGS.version);
    expect(siteSettingsSchema.safeParse(result).success).toBe(true);
  });

  it("既定値を書き換えても元の DEFAULT_SITE_SETTINGS は壊れない", () => {
    const result = normalizeSiteSettings(DEFAULT_SITE_SETTINGS);
    result.headerNav[0]!.label = "壊れた";
    expect(DEFAULT_SITE_SETTINGS.headerNav[0]?.label).toBe("作品一覧");
  });
});

describe("visibleHeaderNav", () => {
  it("visible=false の項目を落とし、設定の並びを保つ", () => {
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      headerNav: [
        { key: "billing", label: "プラン", visible: true },
        { key: "works", label: "作品", visible: false },
        { key: "ai", label: "AI設定", visible: true },
        { key: "security", label: "セキュリティ", visible: true },
      ],
    };
    expect(visibleHeaderNav(settings).map((item) => item.key)).toEqual([
      "billing",
      "ai",
      "security",
    ]);
  });

  it("全項目を非表示にすると空配列になる(ヘッダーはブランド名だけ)", () => {
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      headerNav: DEFAULT_SITE_SETTINGS.headerNav.map((item) => ({ ...item, visible: false })),
    };
    expect(visibleHeaderNav(settings)).toEqual([]);
  });
});

describe("visibleWorkTabs", () => {
  it("表示対象だけを設定の並びで返す", () => {
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      workTabs: DEFAULT_WORK_TABS.map((tab) => ({ ...tab, visible: tab.key === "body" })),
    };
    expect(visibleWorkTabs(settings)).toEqual([{ key: "body", label: "本文", visible: true }]);
  });

  it("全タブを非表示にしても本文タブだけは残す", () => {
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      workTabs: DEFAULT_WORK_TABS.map((tab) => ({ ...tab, visible: false })),
    };
    const tabs = visibleWorkTabs(settings);
    expect(tabs).toHaveLength(1);
    expect(tabs[0]).toMatchObject({ key: "body", visible: true });
  });

  it("保存済み設定に本文タブが無くても本文タブを返す", () => {
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      workTabs: [{ key: "cover", label: "表紙", visible: false }],
    };
    expect(visibleWorkTabs(settings)).toEqual([{ key: "body", label: "本文", visible: true }]);
  });
});

describe("key と遷移先の対応", () => {
  it("ヘッダーナビの key はすべて遷移先を持つ", () => {
    for (const item of DEFAULT_SITE_SETTINGS.headerNav) {
      expect(HEADER_NAV_HREF[item.key]).toMatch(/^\//);
    }
  });

  it("作品タブの key はすべて相対パスを持つ(本文だけ空文字)", () => {
    expect(WORK_TAB_PATH.body).toBe("");
    for (const tab of DEFAULT_WORK_TABS) {
      expect(typeof WORK_TAB_PATH[tab.key]).toBe("string");
    }
  });
});
