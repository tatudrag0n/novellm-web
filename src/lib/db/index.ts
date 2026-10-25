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
      author text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    ALTER TABLE works ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_works_user ON works (user_id, updated_at)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS units (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      parent_id uuid REFERENCES units(id) ON DELETE CASCADE,
      kind text NOT NULL,
      title text NOT NULL DEFAULT '',
      sort_key text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_units_parent ON units (parent_id, sort_key)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS unit_docs (
      unit_id uuid PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
      doc_json text NOT NULL,
      plain_text text NOT NULL DEFAULT '',
      char_count integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS doc_revisions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      unit_id uuid NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      doc_json text NOT NULL,
      plain_text text NOT NULL,
      char_count integer NOT NULL,
      reason text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_revisions_unit ON doc_revisions (unit_id, created_at)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_findings (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      unit_id uuid NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      mode text NOT NULL DEFAULT 'proofread',
      kind text NOT NULL,
      quote_text text NOT NULL,
      reason text NOT NULL,
      suggestion text,
      uncertainty real NOT NULL DEFAULT 0.5,
      status text NOT NULL DEFAULT 'pending',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_findings_unit ON ai_findings (unit_id, status, created_at)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS characters (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      name text NOT NULL,
      kana text NOT NULL DEFAULT '',
      aliases text NOT NULL DEFAULT '[]',
      color text,
      role text NOT NULL DEFAULT '',
      age text NOT NULL DEFAULT '',
      appearance text NOT NULL DEFAULT '',
      personality text NOT NULL DEFAULT '',
      background text NOT NULL DEFAULT '',
      notes text NOT NULL DEFAULT '',
      is_active integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_characters_work ON characters (work_id, is_active)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS world_terms (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      term text NOT NULL,
      reading text NOT NULL DEFAULT '',
      category text NOT NULL DEFAULT '',
      description text NOT NULL DEFAULT '',
      notes text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_world_terms_work ON world_terms (work_id, term)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS timeline_points (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      title text NOT NULL,
      date_label text NOT NULL DEFAULT '',
      description text NOT NULL DEFAULT '',
      sort_key text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_timeline_work ON timeline_points (work_id, sort_key)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS expressions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      text text NOT NULL,
      type text NOT NULL,
      intensity integer NOT NULL DEFAULT 3,
      emotion_tags text NOT NULL DEFAULT '[]',
      scene_tags text NOT NULL DEFAULT '[]',
      usage_conditions text NOT NULL DEFAULT '',
      avoid_conditions text NOT NULL DEFAULT '',
      target_char_ids text NOT NULL DEFAULT '[]',
      source_memo text NOT NULL DEFAULT '',
      is_fixed integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_expressions_work ON expressions (work_id, type)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS expression_usage (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      expression_id uuid NOT NULL REFERENCES expressions(id) ON DELETE CASCADE,
      unit_id uuid NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      occurred_at timestamptz NOT NULL DEFAULT now(),
      note text NOT NULL DEFAULT ''
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_expression_usage_expr ON expression_usage (expression_id, occurred_at)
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
