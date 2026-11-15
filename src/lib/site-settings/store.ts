/**
 * サイト設定のサーバー側ストア(D1 永続化)。
 *
 * - 保存先は D1 の site_settings テーブル 1 行(key="global", value=JSON 文字列)。
 * - 読み込みは必ず normalizeSiteSettings を通すため、列追加や壊れた JSON でも落ちない。
 * - Workers は isolate ごとにモジュール状態を持つので、30 秒 TTL のプロセス内キャッシュを置く。
 *   save 時はキャッシュを捨てて、次の読み込みで必ず DB の値を読み直す。
 * - クライアント側(管理画面の保存処理)は API 経由でこの store を呼ぶ。
 */

import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { siteSettings } from "@/lib/db/schema";
import { DEFAULT_SITE_SETTINGS, normalizeSiteSettings, type SiteSettings } from "./types";

/** 単一行運用のための主キー */
export const SITE_SETTINGS_KEY = "global";

/** プロセス内キャッシュの寿命(ミリ秒) */
export const SITE_SETTINGS_CACHE_TTL_MS = 30_000;

let cache: { value: SiteSettings; at: number } | null = null;

/** テスト用。次の getSiteSettings で必ず DB から読み直させる */
export function clearSiteSettingsCache(): void {
  cache = null;
}

/** DB の value 列(JSON 文字列)を安全にパースする。壊れていても例外は投げない */
function parseSettingsValue(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    console.warn("[site-settings] 保存されている JSON を解釈できないため既定値を使います");
    return null;
  }
}

/**
 * 現在のサイト設定を返す。
 * 行が無い・JSON が壊れている・DB エラーのいずれでも既定値にフォールバックする。
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  const now = Date.now();
  if (cache && now - cache.at < SITE_SETTINGS_CACHE_TTL_MS) {
    return cache.value;
  }

  try {
    const db = await getDb();
    const row = (
      await db
        .select({ value: siteSettings.value })
        .from(siteSettings)
        .where(eq(siteSettings.key, SITE_SETTINGS_KEY))
        .limit(1)
    )[0];
    const value = normalizeSiteSettings(row ? parseSettingsValue(row.value) : null);
    cache = { value, at: Date.now() };
    return value;
  } catch (e) {
    console.warn("[site-settings] 読み込みに失敗したため既定値を使います", e);
    return normalizeSiteSettings(DEFAULT_SITE_SETTINGS);
  }
}

/**
 * 入力(API ボディ・管理画面の下書き)を補正して保存し、保存した値を返す。
 * 入力の検証は呼び出し側(API)で siteSettingsSchema を使い、ここでは補正だけ行う。
 */
export async function saveSiteSettings(input: unknown): Promise<SiteSettings> {
  const settings = normalizeSiteSettings(input);
  const value = JSON.stringify(settings);
  const updatedAt = new Date();

  const db = await getDb();
  await db
    .insert(siteSettings)
    .values({ key: SITE_SETTINGS_KEY, value, updatedAt })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value, updatedAt },
    });

  // 保存直後の読み込みで古い値を返さないようキャッシュを捨てる
  clearSiteSettingsCache();
  return settings;
}
