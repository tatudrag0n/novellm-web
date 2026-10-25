/**
 * BYOK API キーの暗号化。
 * Web Crypto (AES-GCM) を使い、Node / Cloudflare Workers の両方で動作させる。
 *
 * - BYOK_MASTER_KEY: 32 バイトの鍵を base64 で指定する
 * - payload は `iv.ciphertext(認証タグ込み)` の base64 連結
 */

const KEY_VERSION = 1;
const IV_BYTES = 12;

/** 開発用フォールバック。本番では必ず BYOK_MASTER_KEY を設定する */
const DEV_MASTER_KEY = new TextEncoder().encode("novellm-dev-master-key-32bytes!!");

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function masterKeyBytes(): Uint8Array {
  const raw = process.env.BYOK_MASTER_KEY;
  if (raw) {
    const bytes = base64ToBytes(raw);
    if (bytes.length !== 32) {
      throw new Error("BYOK_MASTER_KEY は 32 バイトの base64 で指定してください");
    }
    return bytes;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("本番では BYOK_MASTER_KEY が必須です");
  }
  return DEV_MASTER_KEY;
}

async function importMasterKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    masterKeyBytes() as BufferSource,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface EncryptedKey {
  payload: string;
  version: number;
}

export async function encryptApiKey(plaintext: string): Promise<EncryptedKey> {
  if (plaintext === "") throw new Error("API キーが空です");
  const key = await importMasterKey();
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plaintext) as BufferSource,
  );
  return {
    payload: `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(ciphertext))}`,
    version: KEY_VERSION,
  };
}

export async function decryptApiKey(
  payload: string,
  version: number = KEY_VERSION,
): Promise<string> {
  if (version !== KEY_VERSION) {
    throw new Error(`未対応のキーバージョンです: ${version}`);
  }
  const parts = payload.split(".");
  if (parts.length !== 2) throw new Error("暗号化キーの形式が不正です");
  const iv = base64ToBytes(parts[0]);
  const data = base64ToBytes(parts[1]);
  const key = await importMasterKey();
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      data as BufferSource,
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new Error("API キーの復号に失敗しました(鍵の不一致または改ざん)");
  }
}

/** 画面表示用のマスク。平文は返さない */
export function maskApiKey(key: string): string {
  if (key.length <= 8) return `…${key.slice(-4)}`;
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}
