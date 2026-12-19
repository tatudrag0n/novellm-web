import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { assertFeature } from "./guard";
import { getEffectivePlan } from "./store";
import type { Feature } from "./plans";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-guard-${crypto.randomUUID()}.db`;

const ALL_FEATURES: Feature[] = [
  "settings_library",
  "generate",
  "voice_input",
  "image_generation",
];

describe("assertFeature(ベータ期間中)", () => {
  it("Free ユーザーでも全機能のゲートを通る", async () => {
    const db = await getDb();
    await db
      .insert(users)
      .values({ id: "free-user", email: "free@example.com" })
      .onConflictDoNothing();
    // サブスクリプションなし = Free プランであることを先に確認する
    expect(await getEffectivePlan("free-user")).toBe("free");
    for (const feature of ALL_FEATURES) {
      await expect(assertFeature("free-user", feature)).resolves.toBeUndefined();
    }
  });
});
