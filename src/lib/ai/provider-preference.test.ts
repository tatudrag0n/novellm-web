import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AI_PROVIDER_STORAGE_KEY,
  readStoredProviderId,
  storeProviderId,
} from "./provider-preference";

const PROVIDER_ID = "11111111-2222-4333-8444-555555555555";

/** localStorage の代わりに使うメモリ実装 */
function createStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      map.set(key, value);
    },
    removeItem: (key: string): void => {
      map.delete(key);
    },
    map,
  };
}

/** window.localStorage だけを持つ最小の window を差し込む */
function stubWindow(storage: unknown): void {
  vi.stubGlobal("window", { localStorage: storage });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readStoredProviderId / storeProviderId", () => {
  it("SSR(window が無い)では undefined を返し、保存しても落ちない", () => {
    expect(typeof window).toBe("undefined");
    expect(readStoredProviderId()).toBeUndefined();
    expect(() => storeProviderId(PROVIDER_ID)).not.toThrow();
  });

  it("未設定なら undefined", () => {
    stubWindow(createStorage());
    expect(readStoredProviderId()).toBeUndefined();
  });

  it("保存したプロバイダー id を読み戻す", () => {
    const storage = createStorage();
    stubWindow(storage);

    storeProviderId(PROVIDER_ID);
    expect(storage.map.get(AI_PROVIDER_STORAGE_KEY)).toBe(PROVIDER_ID);
    expect(readStoredProviderId()).toBe(PROVIDER_ID);
  });

  it("前後の空白は落として保存する", () => {
    const storage = createStorage();
    stubWindow(storage);

    storeProviderId(`  ${PROVIDER_ID}  `);
    expect(storage.map.get(AI_PROVIDER_STORAGE_KEY)).toBe(PROVIDER_ID);
  });

  it("null / 空文字を渡すと削除する", () => {
    const storage = createStorage();
    stubWindow(storage);

    storeProviderId(PROVIDER_ID);
    storeProviderId(null);
    expect(storage.map.has(AI_PROVIDER_STORAGE_KEY)).toBe(false);

    storeProviderId(PROVIDER_ID);
    storeProviderId("   ");
    expect(storage.map.has(AI_PROVIDER_STORAGE_KEY)).toBe(false);
  });

  it("プロバイダー id の形式(UUID)でない値は無視する", () => {
    const storage = createStorage();
    stubWindow(storage);

    storage.map.set(AI_PROVIDER_STORAGE_KEY, "provider-xyz");
    expect(readStoredProviderId()).toBeUndefined();

    storage.map.set(AI_PROVIDER_STORAGE_KEY, "");
    expect(readStoredProviderId()).toBeUndefined();
  });

  it("localStorage が例外を投げても落ちない", () => {
    stubWindow({
      getItem: () => {
        throw new Error("localStorage is not available");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("localStorage is not available");
      },
    });

    expect(readStoredProviderId()).toBeUndefined();
    expect(() => storeProviderId(PROVIDER_ID)).not.toThrow();
    expect(() => storeProviderId(null)).not.toThrow();
  });
});
