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
