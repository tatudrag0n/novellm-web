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
 * - 末尾に /chat/completions や /responses まで含めて貼られた base URL は
 *   その分を剥がす（呼び出し側がパスを付けるため、二重になると 404 になる）。
 * - Mistral は公式の通常経路 /v1（Chat Completions 形式を受け付ける）を使う。
 *   /openai/v1 はプレビューで、アカウント側で有効でないと認証付きでも
 *   404（no Route matched）になる場合があるため使わない。パス不足（空・/）や
 *   一時期のプリセットで保存された /openai/v1 も、呼び出し時に /v1 へ寄せる。
 */
export function normalizeProviderBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    let path = url.pathname.replace(/\/+$/, "");
    path = path.replace(/\/(chat\/completions|responses)$/, "");
    if (url.hostname === "api.mistral.ai") {
      if (path === "" || path === "/v1" || path === "/openai" || path === "/openai/v1") {
        path = "/v1";
      }
    }
    url.pathname = path || "/";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/\/(chat\/completions|responses)$/, "");
  }
}

/**
 * 実際に使うプロトコル。
 * Mistral には OpenAI Responses / Anthropic Messages のルートが無く、
 * 保存済み設定の protocol が何であっても 404（no Route matched）になるため、
 * api.mistral.ai 宛ては常に OpenAI Chat Completions 形式で呼ぶ。
 */
export function resolveProviderProtocol<T extends string>(baseUrl: string, protocol: T): T | "openai_chat" {
  return isMistral(baseUrl) ? "openai_chat" : protocol;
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
  if (/no route matched|route.*not.*(found|matched)|no such route/.test(d)) {
    return "エンドポイント URL かプロトコル設定が合っていません。base URL とプロトコル（OpenAI Chat Completions 等）を確認してください。";
  }
  if (/invalid model|model.*not.*(found|available|exist)|not available in your|unknown model/.test(d)) {
    return "モデル名が存在しないか、このキーのプランでは使えないモデルです。モデル名とプランの利用可能モデルを確認してください。";
  }
  if (status === 404) {
    return "エンドポイント URL かモデル名が合っていません。base URL・プロトコル設定とモデル名を確認してください。";
  }
  if (status === 429) {
    return "レート制限（短時間の上限）に当たっています。少し待ってから再試行してください。";
  }
  if (
    (status === 400 || status === 422) &&
    /temperature|reasoning_effort|reasoning effort|max_tokens|max_completion_tokens|unsupported.*parameter|unknown parameter|unrecognized/.test(d)
  ) {
    return "このモデルが受け付けないパラメータを送っていました。自動で外して再試行しても直らない場合は、モデルを変えてみてください。";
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
