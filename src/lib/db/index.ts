import { mkdirSync } from "node:fs";
import { sql } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";

export type AppDb = PgliteDatabase<typeof schema> | NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  novellmDb?: Promise<AppDb>;
};

async function ensureSchema(db: AppDb): Promise<void> {
  // 開発用の最小スキーマ。本番は drizzle-kit のマイグレーションを使う。
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      name text,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS user_api_keys (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider text NOT NULL,
      label text NOT NULL,
      base_url text NOT NULL,
      model text NOT NULL,
      protocol text NOT NULL,
      encrypted_key text NOT NULL,
      key_mask text NOT NULL,
      key_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS user_api_keys_user_label_uq
      ON user_api_keys (user_id, label)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS works (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title text NOT NULL,
      author text,
      storage_key text,
      size_bytes integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function createDb(): Promise<AppDb> {
  if (process.env.DATABASE_URL) {
    const [{ neon }, { drizzle }] = await Promise.all([
      import("@neondatabase/serverless"),
      import("drizzle-orm/neon-http"),
    ]);
    const db = drizzle(neon(process.env.DATABASE_URL), { schema });
    await ensureSchema(db);
    return db;
  }

  const [{ PGlite }, { drizzle }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
  ]);
  const dataDir = process.env.PGLITE_DIR ?? ".data/pglite";
  mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await ensureSchema(db);
  return db;
}

/** プロセス内で 1 つの DB 接続を共有する */
export function getDb(): Promise<AppDb> {
  if (!globalForDb.novellmDb) {
    globalForDb.novellmDb = createDb();
  }
  return globalForDb.novellmDb;
}
