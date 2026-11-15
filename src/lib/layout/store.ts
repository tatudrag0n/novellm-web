/**
 * レイアウト設定のクライアント用 fetch ラッパ。
 *
 * - loadLayout: 失敗しても既定レイアウトで描画を続ける。
 *   ただし例外を握りつぶさず、日本語メッセージを onError と console.warn で必ず知らせる。
 * - saveLayout: 失敗は LayoutRequestError(日本語メッセージ)として呼び出し側へ投げる。
 */

import { DEFAULT_LAYOUT, normalizeLayout, type WorkLayout } from "./types";

export class LayoutRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LayoutRequestError";
  }
}

export interface LoadLayoutOptions {
  /** 読み込みに失敗したときの通知先(パネル内のエラー表示に使う) */
  onError?: (message: string) => void;
}

const LOAD_FALLBACK = "レイアウト設定の読み込みに失敗しました。既定のレイアウトで表示します。";
const LOAD_NETWORK_FALLBACK =
  "レイアウト設定を読み込めませんでした(通信エラー)。既定のレイアウトで表示します。";
const SAVE_FALLBACK = "レイアウト設定を保存できませんでした。";
const SAVE_NETWORK_FALLBACK = "レイアウト設定を保存できませんでした(通信エラー)。";
const LOGIN_REQUIRED = "ログインが必要です。ログインし直してからレイアウト設定を操作してください。";

export function layoutApiUrl(workId: string): string {
  return `/api/works/${encodeURIComponent(workId)}/layout`;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  if (response.status === 401) return LOGIN_REQUIRED;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (body && typeof body === "object" && "error" in body) {
    const message = (body as { error?: unknown }).error;
    if (typeof message === "string" && message.trim() !== "") return message;
  }
  return fallback;
}

/** 作品のレイアウトを読み込む。失敗時は既定値 + onError(日本語) */
export async function loadLayout(
  workId: string,
  options: LoadLayoutOptions = {},
): Promise<WorkLayout> {
  try {
    const response = await fetch(layoutApiUrl(workId), { cache: "no-store" });
    if (!response.ok) {
      throw new LayoutRequestError(await readErrorMessage(response, LOAD_FALLBACK));
    }
    const body = (await response.json()) as { layout?: unknown };
    return normalizeLayout(body.layout);
  } catch (error) {
    const message =
      error instanceof LayoutRequestError ? error.message : LOAD_NETWORK_FALLBACK;
    options.onError?.(message);
    console.warn(`[layout] ${message}`);
    return { ...DEFAULT_LAYOUT };
  }
}

/** 作品のレイアウトを保存する。失敗時は日本語メッセージの例外を投げる */
export async function saveLayout(workId: string, layout: WorkLayout): Promise<void> {
  const payload = normalizeLayout(layout);
  let response: Response;
  try {
    response = await fetch(layoutApiUrl(workId), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layout: payload }),
      cache: "no-store",
    });
  } catch {
    throw new LayoutRequestError(SAVE_NETWORK_FALLBACK);
  }
  if (!response.ok) {
    throw new LayoutRequestError(await readErrorMessage(response, SAVE_FALLBACK));
  }
}
