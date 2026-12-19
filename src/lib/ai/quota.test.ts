import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/byok/store", () => ({
  getDefaultProviderWithKey: vi.fn(),
  getDefaultImageProviderWithKey: vi.fn(),
}));

import { getDefaultImageProviderWithKey, getDefaultProviderWithKey } from "@/lib/byok/store";
import { getDb } from "@/lib/db";
import { aiUsage, users } from "@/lib/db/schema";
import { assertAiQuota, currentPeriod } from "./quota";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-quota-${crypto.randomUUID()}.db`;

const mockedTextKey = vi.mocked(getDefaultProviderWithKey);
const mockedImageKey = vi.mocked(getDefaultImageProviderWithKey);

const ownKey = { id: "own-1" } as never;

beforeEach(async () => {
  vi.clearAllMocks();
  delete process.env.NOVELLM_SYSTEM_AI_ENABLED;
  const db = await getDb();
  await db
    .insert(users)
    .values({ id: "free-user", email: "free@example.com", aiMode: "byok" })
    .onConflictDoNothing();
});

describe("assertAiQuota(ベータ期間中)", () => {
  it("Free + 自分のキーがあればテキスト生成系を通す", async () => {
    mockedTextKey.mockResolvedValue(ownKey);
    await expect(assertAiQuota("free-user", "free", "text")).resolves.toBeUndefined();
  });

  it("Free + キーがなければ BYOK 登録を案内して止める", async () => {
    mockedTextKey.mockResolvedValue(null);
    await expect(assertAiQuota("free-user", "free", "text")).rejects.toThrow(/BYOK/);
  });

  it("画像は自分のキーがあっても月 20 枚で止める(KV 無料枠対策)", async () => {
    mockedImageKey.mockResolvedValue(ownKey);
    const db = await getDb();
    await db
      .insert(aiUsage)
      .values({ userId: "free-user", period: currentPeriod(), imageCount: 20 })
      .onConflictDoUpdate({
        target: [aiUsage.userId, aiUsage.period],
        set: { imageCount: 20 },
      });
    await expect(assertAiQuota("free-user", "free", "image")).rejects.toThrow(/月 20 枚/);
  });

  it("画像が上限未満なら通す", async () => {
    mockedImageKey.mockResolvedValue(ownKey);
    const db = await getDb();
    await db
      .insert(aiUsage)
      .values({ userId: "free-user", period: currentPeriod(), imageCount: 19 })
      .onConflictDoUpdate({
        target: [aiUsage.userId, aiUsage.period],
        set: { imageCount: 19 },
      });
    await expect(assertAiQuota("free-user", "free", "image")).resolves.toBeUndefined();
  });
});
