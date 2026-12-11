import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { siteSettings } from "@/lib/db/schema";
import {
  clearSiteSettingsCache,
  getSiteSettings,
  saveSiteSettings,
  SITE_SETTINGS_CACHE_TTL_MS,
  SITE_SETTINGS_KEY,
} from "./store";
import { DEFAULT_SITE_SETTINGS, DEFAULT_WORK_TABS, type SiteSettings } from "./types";

// DB を使うテストは専用の SQLite ファイルで動かす(password.db.test.ts / backup.test.ts と同じ流儀)
const DB_PATH = `.data/test-site-settings-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;

/** store を通さず生の行を書く(壊れた JSON・キャッシュ検証用) */
async function writeRaw(value: string): Promise<void> {
  const db = await getDb();
  const updatedAt = new Date();
  await db
    .insert(siteSettings)
    .values({ key: SITE_SETTINGS_KEY, value, updatedAt })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt } });
}

async function resetTable(): Promise<void> {
  const db = await getDb();
  await db.delete(siteSettings);
  clearSiteSettingsCache();
}

const settingsWith = (patch: Partial<SiteSettings>): SiteSettings => ({
  ...DEFAULT_SITE_SETTINGS,
  ...patch,
});

describe("site-settings store", () => {
  beforeEach(async () => {
    await resetTable();
  });

  it("行が無いときは既定値を返す", async () => {
    await expect(getSiteSettings()).resolves.toEqual(DEFAULT_SITE_SETTINGS);
  });

  it("保存した値をそのまま取得できる(ラウンドトリップ)", async () => {
    const input = settingsWith({
      siteName: "テスト書庫",
      themeDefault: "yozora",
      workTabs: DEFAULT_WORK_TABS.map((tab) => (tab.key === "cover" ? { ...tab, visible: false } : tab)),
    });

    const saved = await saveSiteSettings(input);
    expect(saved.siteName).toBe("テスト書庫");
    expect(saved.themeDefault).toBe("yozora");

    // save がキャッシュを捨てているので、次の取得は DB からの読み直しになる
    const loaded = await getSiteSettings();
    expect(loaded).toEqual(saved);
    expect(loaded.workTabs.find((tab) => tab.key === "cover")?.visible).toBe(false);
  });

  it("同じ行を繰り返し保存しても 1 行のまま更新される(upsert)", async () => {
    await saveSiteSettings(settingsWith({ siteName: "一回目" }));
    await saveSiteSettings(settingsWith({ siteName: "二回目" }));

    const db = await getDb();
    const rows = await db.select({ key: siteSettings.key }).from(siteSettings);
    expect(rows).toHaveLength(1);
    expect((await getSiteSettings()).siteName).toBe("二回目");
  });

  it("不正な入力でも補正して保存する", async () => {
    const saved = await saveSiteSettings({
      version: 99,
      siteName: "   ",
      themeDefault: "neon",
      headerNav: [{ key: "unknown-nav", label: "謎", visible: true }],
    });

    expect(saved.version).toBe(DEFAULT_SITE_SETTINGS.version);
    expect(saved.siteName).toBe(DEFAULT_SITE_SETTINGS.siteName);
    expect(saved.themeDefault).toBe("paper");
    expect(saved.headerNav.map((item) => item.key)).toEqual(["works", "explore", "ai", "billing", "security"]);
  });

  it("DB の JSON が壊れていても既定値を返す", async () => {
    await writeRaw("{壊れた JSON");
    clearSiteSettingsCache();

    await expect(getSiteSettings()).resolves.toEqual(DEFAULT_SITE_SETTINGS);
  });

  it("30 秒 TTL のプロセス内キャッシュが効き、clearSiteSettingsCache で読み直す", async () => {
    expect(SITE_SETTINGS_CACHE_TTL_MS).toBe(30_000);

    await saveSiteSettings(settingsWith({ siteName: "キャッシュ前" }));
    expect((await getSiteSettings()).siteName).toBe("キャッシュ前");

    // store を通さず DB だけ書き換える → TTL 内なのでキャッシュの古い値が返る
    await writeRaw(JSON.stringify(settingsWith({ siteName: "DBだけ更新" })));
    expect((await getSiteSettings()).siteName).toBe("キャッシュ前");

    clearSiteSettingsCache();
    expect((await getSiteSettings()).siteName).toBe("DBだけ更新");
  });
});
