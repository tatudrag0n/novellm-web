import { randomUUID } from "node:crypto";

/** プロセス内で安定したセッション ID(OpenCode Go のルーティング用) */
const OPENCODE_SESSION_ID = randomUUID();

export function isOpenCodeGo(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.endsWith("opencode.ai");
  } catch {
    return false;
  }
}

/**
 * プロバイダー共通のリクエストヘッダー。
 * OpenCode Go は x-opencode-session がないと 400 (MissingSessionID) になる。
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
  return headers;
}
