import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * BYOK API キーの暗号化。
 * AES-256-GCM のエンベロープ暗号化(現段階は単一のマスターキー)。
 *
 * - BYOK_MASTER_KEY: 32 バイトの鍵を base64 で指定する
 * - 本番では KMS のデータキーに置き換える(key_version で移行できるようにしてある)
 */

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const CURRENT_KEY_VERSION = 1;

/** 開発用フォールバック。本番では必ず BYOK_MASTER_KEY を設定する */
const DEV_MASTER_KEY = Buffer.from("novellm-dev-master-key-32bytes!!", "utf8");

function masterKey(): Buffer {
  const raw = process.env.BYOK_MASTER_KEY;
  if (raw) {
    const buf = Buffer.from(raw, "base64");
    if (buf.length !== 32) {
      throw new Error("BYOK_MASTER_KEY は 32 バイトの base64 で指定してください");
    }
    return buf;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("本番では BYOK_MASTER_KEY が必須です");
  }
  return DEV_MASTER_KEY;
}

export interface EncryptedKey {
  /** `iv.tag.ciphertext` の base64 連結 */
  payload: string;
  version: number;
}

export function encryptApiKey(plaintext: string): EncryptedKey {
  if (plaintext === "") throw new Error("API キーが空です");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, masterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    payload: [iv, tag, ciphertext].map((b) => b.toString("base64")).join("."),
    version: CURRENT_KEY_VERSION,
  };
}

export function decryptApiKey(payload: string, version: number = CURRENT_KEY_VERSION): string {
  if (version !== CURRENT_KEY_VERSION) {
    throw new Error(`未対応のキーバージョンです: ${version}`);
  }
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("暗号化キーの形式が不正です");
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  const decipher = createDecipheriv(ALGORITHM, masterKey(), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("API キーの復号に失敗しました(鍵の不一致または改ざん)");
  }
}

/** 画面表示用のマスク。平文は返さない */
export function maskApiKey(key: string): string {
  if (key.length <= 8) return `…${key.slice(-4)}`;
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}
