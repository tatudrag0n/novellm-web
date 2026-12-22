/** プロセス内で安定したセッション ID(OpenCode Go のルーティング用) */
const OPENCODE_SESSION_ID = crypto.randomUUID();

function hostnameOf(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return null;
  }
}

export function isOpenCodeGo(baseUrl: string): boolean {
  return hostnameOf(baseUrl)?.endsWith("opencode.ai") ?? false;
}

export function isOpenRouter(baseUrl: string): boolean {
  return hostnameOf(baseUrl)?.endsWith("openrouter.ai") ?? false;
}

/**
 * プロバイダー共通のリクエストヘッダー。
 * OpenCode Go は x-opencode-session がないと 400 (MissingSessionID) になる。
 * OpenRouter は任意の HTTP-Referer / X-Title を送るとアプリ識別に使われる。
 */
export function providerHeaders(
  baseUrl: string,
  apiKey: string,
  auth: "bearer" | "x-api-key" = "bearer",
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth === "x-api-key") {
    headers["x-api-key"] = apiKey;
  } else {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (isOpenCodeGo(baseUrl)) {
    headers["x-opencode-session"] = OPENCODE_SESSION_ID;
  }
  if (isOpenRouter(baseUrl)) {
    headers["HTTP-Referer"] = "https://novellm.mct-official.com";
    headers["X-Title"] = "Novellm";
  }
  return headers;
}

export function isMistral(baseUrl: string): boolean {
  return hostnameOf(baseUrl) === "api.mistral.ai";
}

/**
 * 保存済み base URL の読み替え。
 * Mistral の通常 /v1 は native 形式で、OpenAI 互換クライアント向けは
 * 公式ドキュメント上 /openai/v1。旧プリセットで保存された設定も
 * そのまま動くよう、呼び出し時に互換パスへ寄せる。
 */
export function normalizeProviderBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    if (url.hostname === "api.mistral.ai" && url.pathname.replace(/\/+$/, "") === "/v1") {
      url.pathname = "/openai/v1";
      return url.toString().replace(/\/+$/, "");
    }
  } catch {
    return trimmed;
  }
  return trimmed;
}

/** 接続失敗時に、ステータスから原因の当たりを日本語で添える */
export function providerErrorHint(status: number, detail: string): string {
  const d = detail.toLowerCase();
  if (status === 401 || status === 403) {
    return "API キーが無効か、このキーでは API 利用が許可されていません。キーの貼り付けミスと、プロバイダー側で API 利用が有効かを確認してください。";
  }
  if (status === 402 || /subscription|payment|credit|billing/.test(d)) {
    return "プロバイダー側のプラン・残高で API 利用が止まっています。Mistral の無料モードは API 利用枠がない場合があります。";
  }
  if (status === 404 || /invalid model|model.*not.*(found|available)|not available in your/.test(d)) {
    return "モデル名が存在しないか、このキーのプランでは使えないモデルです。モデル名とプランの利用可能モデルを確認してください。";
  }
  if (status === 429) {
    return "レート制限（短時間の上限）に当たっています。少し待ってから再試行してください。";
  }
  if (status === 400 || status === 422) {
    return "リクエスト形式がプロバイダーに拒否されました。モデル名と base URL を確認してください。";
  }
  return "";
}

export function formatProviderError(status: number, detail: string): string {
  const hint = providerErrorHint(status, detail);
  return `HTTP ${status}${detail ? `: ${detail}` : ""}${hint ? `（${hint}）` : ""}`;
}
