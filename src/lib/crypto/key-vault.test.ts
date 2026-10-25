import { describe, expect, it } from "vitest";
import { decryptApiKey, encryptApiKey, maskApiKey } from "./key-vault";

describe("key-vault", () => {
  it("暗号化したキーを復号できる", async () => {
    const key = "sk-test-1234567890abcdef";
    const encrypted = await encryptApiKey(key);
    expect(encrypted.version).toBe(1);
    expect(encrypted.payload).not.toContain(key);
    expect(await decryptApiKey(encrypted.payload, encrypted.version)).toBe(key);
  });

  it("同じ平文でも毎回異なる暗号文になる", async () => {
    const a = await encryptApiKey("sk-same-key");
    const b = await encryptApiKey("sk-same-key");
    expect(a.payload).not.toBe(b.payload);
  });

  it("改ざんされた暗号文は復号できない", async () => {
    const encrypted = await encryptApiKey("sk-test");
    const parts = encrypted.payload.split(".");
    parts[1] = btoa("tampered");
    await expect(decryptApiKey(parts.join("."), 1)).rejects.toThrow("復号に失敗");
  });

  it("未対応のキーバージョンは拒否する", async () => {
    const encrypted = await encryptApiKey("sk-test");
    await expect(decryptApiKey(encrypted.payload, 99)).rejects.toThrow("未対応のキーバージョン");
  });

  it("空のキーは拒否する", async () => {
    await expect(encryptApiKey("")).rejects.toThrow("API キーが空です");
  });

  it("表示用にマスクする", () => {
    expect(maskApiKey("sk-1234567890abcdef")).toBe("sk-…cdef");
    expect(maskApiKey("short")).toBe("…hort");
  });
});
