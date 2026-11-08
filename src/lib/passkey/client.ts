import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

/**
 * パスキーのブラウザ側処理でよく失敗する原因を、実行前に検出して日本語で返す。
 *
 * ブラウザは失敗を "The operation either timed out or was not allowed." という
 * NotAllowedError 1 種類に丸めて返すため、原因が分からないまま再試行を繰り返すことになる。
 * 事前に分かる条件だけはここで止める。
 */
export function detectPasskeyBlocker(
  input: {
    isSecureContext: boolean;
    hasPublicKeyCredential: boolean;
    hostname: string;
  },
  options: Record<string, unknown>,
): string | null {
  if (!input.isSecureContext) {
    return `この URL(${input.hostname})は安全な接続ではありません。https:// の URL か http://localhost で開いてください。`;
  }
  if (!input.hasPublicKeyCredential) {
    return "このブラウザはパスキーに対応していません。Chrome / Edge / Safari の最新版でお試しください。";
  }
  if (options["userVerification"] === "required") {
    return "この端末は生体認証・PIN の確認が必須ですが、確認できませんでした。端末の画面ロック(PIN・指紋・顔)を設定してからお試しください。";
  }
  return null;
}

/**
 * 認証器が返した transports を、次回の allowCredentials に使える値だけに絞る。
 * 端末が返す値をそのまま保存すると、未知の値でログインが失敗する。
 */
export function normalizeTransports(value: unknown): string[] {
  const allowed = new Set(["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"]);
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && allowed.has(item));
}

/**
 * サーバー側で保存済みの transports(JSON 文字列)を allowCredentials 用に復元する。
 * 壊れた値が入っていてもログインを止めない(空配列にして端末の既定に任せる)。
 */
export function parseStoredTransports(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined || raw === "") return [];
  try {
    return normalizeTransports(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** サーバーが返す JSON から、利用者に見せてよいエラー文言だけを取り出す。 */
export function serverErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null && "error" in body) {
    const error = (body as { error?: unknown }).error;
    if (typeof error === "string" && error !== "") return error;
  }
  return fallback;
}

export type PasskeyCredential = RegistrationResponseJSON | AuthenticationResponseJSON;
