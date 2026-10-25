import { describe, expect, it } from "vitest";
import { decryptApiKey, encryptApiKey, maskApiKey } from "./key-vault";

describe("key-vault", () => {
  it("暗号化したキーを復号できる", () => {
    const key = "sk-test-1234567890abcdef";
    const encrypted = encryptApiKey(key);
    expect(encrypted.version).toBe(1);
    expect(encrypted.payload).not.toContain(key);
    expect(decryptApiKey(encrypted.payload, encrypted.version)).toBe(key);
  });

  it("同じ平文でも毎回異なる暗号文になる", () => {
    const a = encryptApiKey("sk-same-key");
    const b = encryptApiKey("sk-same-key");
    expect(a.payload).not.toBe(b.payload);
  });

  it("改ざんされた暗号文は復号できない", () => {
    const encrypted = encryptApiKey("sk-test");
    const parts = encrypted.payload.split(".");
    parts[2] = Buffer.from("tampered").toString("base64");
    expect(() => decryptApiKey(parts.join("."), 1)).toThrow("復号に失敗");
  });

  it("未対応のキーバージョンは拒否する", () => {
    const encrypted = encryptApiKey("sk-test");
    expect(() => decryptApiKey(encrypted.payload, 99)).toThrow("未対応のキーバージョン");
  });

  it("空のキーは拒否する", () => {
    expect(() => encryptApiKey("")).toThrow("API キーが空です");
  });

  it("表示用にマスクする", () => {
    expect(maskApiKey("sk-1234567890abcdef")).toBe("sk-…cdef");
    expect(maskApiKey("short")).toBe("…hort");
  });
});
