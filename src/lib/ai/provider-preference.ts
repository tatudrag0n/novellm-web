/**
 * AI プロバイダーの「選択中」を端末に記憶するヘルパー(クライアント専用)。
 *
 * - 保存先は `localStorage`(キー: `novellm:ai:provider`)。値は BYOK プロバイダーの id。
 * - AI パネル(AiPanel)で選んだ値と、本文エディタの英訳(NovelEditor)が同じ値を見る。
 * - SSR では `window` が無いので常に undefined。localStorage が使えない環境
 *   (プライベートモード等)でも例外を投げず、従来どおり既定プロバイダーで動く。
 * - 壊れた値(プロバイダー id は `crypto.randomUUID()` なので UUID 形式)は無視する。
 *   これで古い値が API のバリデーション(z.uuid())で 400 になるのを防ぐ。
 */

export const AI_PROVIDER_STORAGE_KEY = "novellm:ai:provider";

/** プロバイダー id(BYOK の user_api_keys.id)は UUID v4 形式 */
const PROVIDER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 記憶している選択中のプロバイダー id。未設定・不正値・SSR では undefined */
export function readStoredProviderId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const value = window.localStorage.getItem(AI_PROVIDER_STORAGE_KEY)?.trim() ?? "";
    return PROVIDER_ID_PATTERN.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** 選択中のプロバイダー id を記憶する(null / 空文字で削除) */
export function storeProviderId(providerId: string | null | undefined): void {
  if (typeof window === "undefined") return;
  const value = providerId?.trim() ?? "";
  try {
    if (value === "") {
      window.localStorage.removeItem(AI_PROVIDER_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(AI_PROVIDER_STORAGE_KEY, value);
  } catch {
    // localStorage が使えない環境でもプロバイダー選択そのものは続けられる
  }
}
