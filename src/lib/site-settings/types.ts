import { z } from "zod";

/**
 * サイト全体のレイアウト設定(管理画面から編集する)。
 *
 * - 値は D1 の site_settings テーブルに 1 行(key="global", value=JSON)で保存する。
 * - 適用先: ヘッダーのブランド名・ナビ項目、既定テーマ、作品ページのタブ構成。
 * - 未知のキーや並び順の欠落は normalizeSiteSettings で補正する(将来タブを増やしても壊れない)。
 */

export const SITE_SETTINGS_VERSION = 1;

/**
 * 既定テーマとして選べる着せ替えプリセット（+ "system"）。
 * 旧値 "light"/"dark" は normalizeSiteSettings で紙色/夜空へ読み替える。
 */
export const SITE_THEME_DEFAULTS = [
  "paper",
  "bunko",
  "sakura",
  "mori",
  "yuki",
  "yozora",
  "neko",
  "umi",
  "system",
] as const;
export type SiteThemeDefault = (typeof SITE_THEME_DEFAULTS)[number];

/** ヘッダーのナビ項目。key は AppHeader の既存リンクに対応する */
export const SITE_HEADER_NAV_KEYS = ["works", "explore", "ai", "billing", "security"] as const;
export type SiteHeaderNavKey = (typeof SITE_HEADER_NAV_KEYS)[number];

/** 作品ページのタブ。key は WorkTabs の既存タブに対応する */
export const SITE_WORK_TAB_KEYS = [
  "body",
  "chat",
  "characters",
  "world",
  "expressions",
  "settings",
  "ruby",
  "cover",
] as const;
export type SiteWorkTabKey = (typeof SITE_WORK_TAB_KEYS)[number];

export const SITE_LABEL_MAX = 24;

const labelSchema = z.string().trim().min(1).max(SITE_LABEL_MAX);

export const headerNavItemSchema = z.object({
  key: z.enum(SITE_HEADER_NAV_KEYS),
  label: labelSchema,
  visible: z.boolean(),
});

export const workTabItemSchema = z.object({
  key: z.enum(SITE_WORK_TAB_KEYS),
  label: labelSchema,
  visible: z.boolean(),
});

export const siteSettingsSchema = z.object({
  version: z.literal(SITE_SETTINGS_VERSION),
  siteName: labelSchema,
  themeDefault: z.enum(SITE_THEME_DEFAULTS),
  headerNav: z.array(headerNavItemSchema).max(SITE_HEADER_NAV_KEYS.length),
  workTabs: z.array(workTabItemSchema).max(SITE_WORK_TAB_KEYS.length),
});

export type SiteHeaderNavItem = z.infer<typeof headerNavItemSchema>;
export type SiteWorkTabItem = z.infer<typeof workTabItemSchema>;
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

/** 既定のヘッダーナビ(現行の AppHeader と同じ並び・ラベル) */
export const DEFAULT_HEADER_NAV: readonly SiteHeaderNavItem[] = [
  { key: "works", label: "作品一覧", visible: true },
  { key: "explore", label: "公開作品", visible: true },
  { key: "ai", label: "AI設定", visible: true },
  { key: "billing", label: "プラン", visible: true },
  { key: "security", label: "セキュリティ", visible: true },
];

/** 既定の作品タブ(現行の WorkTabs と同じ並び・ラベル) */
export const DEFAULT_WORK_TABS: readonly SiteWorkTabItem[] = [
  { key: "body", label: "本文", visible: true },
  { key: "chat", label: "AIチャット", visible: true },
  { key: "characters", label: "人物設定", visible: true },
  { key: "world", label: "世界観", visible: true },
  { key: "expressions", label: "表現集", visible: true },
  { key: "settings", label: "設定集", visible: true },
  { key: "ruby", label: "ルビ・圏点", visible: true },
  { key: "cover", label: "表紙", visible: true },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  version: SITE_SETTINGS_VERSION,
  siteName: "Novellm",
  themeDefault: "paper",
  headerNav: DEFAULT_HEADER_NAV.map((item) => ({ ...item })),
  workTabs: DEFAULT_WORK_TABS.map((item) => ({ ...item })),
};

/** 既知 key の順序を保ちつつ、重複・未知 key・欠落を補正する */
function normalizeItems<T extends { key: string; label: string; visible: boolean }>(
  input: readonly T[] | undefined,
  defaults: readonly T[],
  order: readonly string[],
): T[] {
  const merged = new Map<string, T>();
  for (const fallback of defaults) merged.set(fallback.key, { ...fallback });
  for (const item of input ?? []) {
    if (!order.includes(item.key)) continue; // 未知 key は捨てる
    const label = item.label.trim().slice(0, SITE_LABEL_MAX);
    merged.set(item.key, {
      ...(merged.get(item.key) ?? (item as T)),
      label: label === "" ? (defaults.find((d) => d.key === item.key)?.label ?? item.key) : label,
      visible: item.visible !== false,
    } as T);
  }
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of input ?? []) {
    if (!order.includes(item.key) || seen.has(item.key)) continue;
    seen.add(item.key);
    result.push(merged.get(item.key)!);
  }
  // 入力に無かった既知項目は既定の並びで末尾に足す
  for (const fallback of defaults) {
    if (!seen.has(fallback.key)) result.push(merged.get(fallback.key)!);
  }
  return result;
}

/** 任意の入力(DB の JSON・API ボディ)を安全な SiteSettings に整える */
export function normalizeSiteSettings(input: unknown): SiteSettings {
  const raw = (input ?? {}) as Partial<Record<keyof SiteSettings, unknown>>;
  const siteNameRaw = typeof raw.siteName === "string" ? raw.siteName.trim() : "";
  // 旧値 light/dark は紙色/夜空へ読み替え、保存済み設定をそのまま受理する
  const rawThemeDefault =
    raw.themeDefault === "light"
      ? "paper"
      : raw.themeDefault === "dark"
        ? "yozora"
        : raw.themeDefault;
  const themeDefault = SITE_THEME_DEFAULTS.includes(rawThemeDefault as SiteThemeDefault)
    ? (rawThemeDefault as SiteThemeDefault)
    : DEFAULT_SITE_SETTINGS.themeDefault;

  const headerNav = normalizeItems(
    Array.isArray(raw.headerNav) ? (raw.headerNav as SiteHeaderNavItem[]) : undefined,
    DEFAULT_HEADER_NAV as readonly SiteHeaderNavItem[],
    SITE_HEADER_NAV_KEYS,
  );
  const workTabs = normalizeItems(
    Array.isArray(raw.workTabs) ? (raw.workTabs as SiteWorkTabItem[]) : undefined,
    DEFAULT_WORK_TABS as readonly SiteWorkTabItem[],
    SITE_WORK_TAB_KEYS,
  );

  return {
    version: SITE_SETTINGS_VERSION,
    siteName: siteNameRaw === "" ? DEFAULT_SITE_SETTINGS.siteName : siteNameRaw.slice(0, SITE_LABEL_MAX),
    themeDefault,
    headerNav,
    workTabs: workTabs.map((tab) => ({ ...tab })),
  };
}

/** 表示対象だけを取り出す(順序は設定のとおり) */
export function visibleHeaderNav(settings: SiteSettings): SiteHeaderNavItem[] {
  return settings.headerNav.filter((item) => item.visible);
}

export function visibleWorkTabs(settings: SiteSettings): SiteWorkTabItem[] {
  // 本文タブは最後の砦なので常に残す(全タブ非表示で行き場が無くなるのを防ぐ)
  const visible = settings.workTabs.filter((item) => item.visible);
  if (visible.length > 0) return visible;
  const body = settings.workTabs.find((item) => item.key === "body");
  return body ? [{ ...body, visible: true }] : [{ key: "body", label: "本文", visible: true }];
}

/** 設定で使うヘッダーナビ key ごとの遷移先 */
export const HEADER_NAV_HREF: Record<SiteHeaderNavKey, string> = {
  works: "/works",
  explore: "/explore",
  ai: "/settings/ai",
  billing: "/settings/billing",
  security: "/settings/security",
};

/** 設定で使う作品タブ key ごとの相対パス(作品 ID は呼び出し側で前置する) */
export const WORK_TAB_PATH: Record<SiteWorkTabKey, string> = {
  body: "",
  chat: "/chat",
  characters: "/characters",
  world: "/world",
  expressions: "/expressions",
  settings: "/settings",
  ruby: "/ruby",
  cover: "/cover",
};
