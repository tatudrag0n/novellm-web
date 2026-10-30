import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { saveProvider } from "./store";
import type { ProviderInput } from "./validate";

// テストごとに新しい SQLite ファイルを使う(スキーマ変更の影響を受けない)
const DB_PATH = `.data/test-byok-store-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;
process.env.BYOK_MASTER_KEY = Buffer.alloc(32, 1).toString("base64");

const input: ProviderInput = {
  provider: "openai",
  label: "テスト",
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  protocol: "openai_chat",
  kind: "text",
  apiKey: "sk-test-0000000000000000",
};

describe("saveProvider", () => {
  it("users 行が無いセッションでは幽霊アカウントを作らず UNAUTHENTICATED で失敗する", async () => {
    await expect(saveProvider("ghost-user", input)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    const db = await getDb();
    const rows = await db.select().from(users).where(eq(users.id, "ghost-user"));
    expect(rows).toEqual([]);
  });

  it("users 行があるセッションでは保存できる", async () => {
    const db = await getDb();
    await db.insert(users).values({ id: "user-1", email: "user-1@example.com" });

    const record = await saveProvider("user-1", input);
    expect(record.label).toBe("テスト");
    expect(record.keyMask).toContain("sk-");
  });
});
