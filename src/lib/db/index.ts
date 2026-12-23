import { sql } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AppDb = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as {
  novellmDb?: Promise<AppDb>;
};

/**
 * テーブル定義。本番 D1 へは `schema.sql` を `pnpm db:migrate` で適用する。
 * この配列と `schema.sql` の一致はテストで検証している。
 */
export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    name text,
    terms_accepted_at integer,
    ai_mode text NOT NULL DEFAULT 'operator',
    is_beta_tester integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS user_passwords (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash text NOT NULL,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS user_api_keys (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    label text NOT NULL,
    base_url text NOT NULL,
    model text NOT NULL,
    protocol text NOT NULL,
    kind text NOT NULL DEFAULT 'text',
    encrypted_key text NOT NULL,
    key_mask text NOT NULL,
    key_version integer NOT NULL DEFAULT 1,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS user_api_keys_user_label_uq
    ON user_api_keys (user_id, label)`,
  `CREATE TABLE IF NOT EXISTS works (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    author text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    visibility text NOT NULL DEFAULT 'private',
    public_slug text,
    published_at integer,
    show_provenance integer NOT NULL DEFAULT 1,
    genre text NOT NULL DEFAULT '',
    length_type text NOT NULL DEFAULT 'long',
    tags text NOT NULL DEFAULT '[]',
    status text NOT NULL DEFAULT 'serializing',
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_works_user ON works (user_id, updated_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_works_public_slug ON works (public_slug)`,
  `CREATE TABLE IF NOT EXISTS units (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    parent_id text REFERENCES units(id) ON DELETE CASCADE,
    kind text NOT NULL,
    title text NOT NULL DEFAULT '',
    sort_key text NOT NULL,
    visibility text NOT NULL DEFAULT 'private',
    published_at integer,
    publish_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_units_parent ON units (parent_id, sort_key)`,
  `CREATE TABLE IF NOT EXISTS unit_docs (
    unit_id text PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
    doc_json text NOT NULL,
    plain_text text NOT NULL DEFAULT '',
    char_count integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS doc_revisions (
    id text PRIMARY KEY,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    doc_json text NOT NULL,
    plain_text text NOT NULL,
    char_count integer NOT NULL,
    reason text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_revisions_unit ON doc_revisions (unit_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS ai_findings (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    mode text NOT NULL DEFAULT 'proofread',
    kind text NOT NULL,
    quote_text text NOT NULL,
    reason text NOT NULL,
    suggestion text,
    uncertainty real NOT NULL DEFAULT 0.5,
    status text NOT NULL DEFAULT 'pending',
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_findings_unit ON ai_findings (unit_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS characters (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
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
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_characters_work ON characters (work_id, is_active)`,
  `CREATE TABLE IF NOT EXISTS world_terms (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    term text NOT NULL,
    reading text NOT NULL DEFAULT '',
    category text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_world_terms_work ON world_terms (work_id, term)`,
  `CREATE TABLE IF NOT EXISTS timeline_points (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title text NOT NULL,
    date_label text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    sort_key text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_timeline_work ON timeline_points (work_id, sort_key)`,
  `CREATE TABLE IF NOT EXISTS expressions (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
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
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_expressions_work ON expressions (work_id, type)`,
  `CREATE TABLE IF NOT EXISTS expression_usage (
    id text PRIMARY KEY,
    expression_id text NOT NULL REFERENCES expressions(id) ON DELETE CASCADE,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    occurred_at integer NOT NULL DEFAULT (unixepoch()),
    note text NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_expression_usage_expr ON expression_usage (expression_id, occurred_at)`,
  `CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key text NOT NULL,
    counter integer NOT NULL DEFAULT 0,
    transports text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_webauthn_user ON webauthn_credentials (user_id)`,
  `CREATE TABLE IF NOT EXISTS passkey_login_tokens (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at integer NOT NULL,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS setting_documents (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    source_name text NOT NULL DEFAULT '',
    distributed_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_setting_docs_work ON setting_documents (work_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS subscriptions (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan text NOT NULL DEFAULT 'free',
    status text NOT NULL DEFAULT 'inactive',
    interval text NOT NULL DEFAULT 'month',
    stripe_customer_id text,
    stripe_subscription_id text,
    current_period_end integer,
    cancel_at_period_end integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS stripe_events (
    id text PRIMARY KEY,
    type text NOT NULL,
    processed_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS passkey_recovery_codes (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash text NOT NULL UNIQUE,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS passkey_recovery_tokens (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at integer NOT NULL,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key text PRIMARY KEY,
    count integer NOT NULL DEFAULT 0,
    window_start integer NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS work_images (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    character_id text REFERENCES characters(id) ON DELETE CASCADE,
    kind text NOT NULL,
    storage_key text NOT NULL,
    mime_type text NOT NULL,
    prompt text NOT NULL DEFAULT '',
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_work_images_work ON work_images (work_id, kind)`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period text NOT NULL,
    text_tokens integer NOT NULL DEFAULT 0,
    image_count integer NOT NULL DEFAULT 0,
    cost_usd real NOT NULL DEFAULT 0,
    request_count integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, period)
  )`,
  `CREATE TABLE IF NOT EXISTS ruby_presets (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text REFERENCES works(id) ON DELETE CASCADE,
    name text NOT NULL,
    ruby_style text NOT NULL DEFAULT 'kanji',
    emph_style text NOT NULL DEFAULT 'dot',
    rules_json text NOT NULL DEFAULT '{}',
    is_default integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ruby_presets_user ON ruby_presets (user_id, work_id)`,
  `CREATE TABLE IF NOT EXISTS site_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS ai_action_backups (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text,
    label text NOT NULL DEFAULT '',
    reason text NOT NULL DEFAULT 'auto',
    payload text NOT NULL,
    images_json text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_backups_user_work ON ai_action_backups (user_id, work_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS doc_provenance (
    unit_id text PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
    segments text NOT NULL DEFAULT '[]',
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS published_snapshots (
    work_id text PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
    content_hash text NOT NULL,
    breakdown text NOT NULL DEFAULT '{}',
    policy_version text NOT NULL DEFAULT 'prov-1',
    published_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS page_views (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    unit_id text NOT NULL DEFAULT '',
    date text NOT NULL,
    count integer NOT NULL DEFAULT 0
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_page_views_unique ON page_views (work_id, unit_id, date)`,
  `CREATE INDEX IF NOT EXISTS idx_page_views_date ON page_views (date)`,
  `CREATE TABLE IF NOT EXISTS work_likes (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  )`,
  `CREATE TABLE IF NOT EXISTS work_ratings (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    score integer NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_work_ratings_work ON work_ratings (work_id)`,
  `CREATE TABLE IF NOT EXISTS unit_likes (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, unit_id)
  )`,
  `CREATE TABLE IF NOT EXISTS bookmarks (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bookmarks_work ON bookmarks (work_id)`,
  `CREATE TABLE IF NOT EXISTS follows (
    follower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (follower_id, author_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_follows_author ON follows (author_id)`,
  `CREATE TABLE IF NOT EXISTS comments (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    unit_id text REFERENCES units(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id text REFERENCES comments(id) ON DELETE CASCADE,
    body text NOT NULL,
    hidden integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_comments_work ON comments (work_id, unit_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL,
    work_id text REFERENCES works(id) ON DELETE CASCADE,
    unit_id text,
    message text NOT NULL DEFAULT '',
    is_read integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, created_at)`,
  `CREATE TABLE IF NOT EXISTS activity_posts (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text REFERENCES works(id) ON DELETE CASCADE,
    body text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_posts (user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_activity_work ON activity_posts (work_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS dialogue_sessions (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title text NOT NULL DEFAULT '',
    character_ids text NOT NULL DEFAULT '[]',
    situation text NOT NULL DEFAULT '',
    lines text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dialogue_work ON dialogue_sessions (work_id, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_dialogue_user ON dialogue_sessions (user_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS work_chat_histories (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  messages text NOT NULL DEFAULT '[]',
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
)`,
];

async function ensureSchema(db: AppDb): Promise<void> {
  for (const statement of SCHEMA_STATEMENTS) {
    await db.run(sql.raw(statement));
  }
  // 既存のローカル DB には CREATE TABLE IF NOT EXISTS で列が増えないため、
  // works の追加列だけ PRAGMA で確認して補う（本番 D1 は migration で適用）
  const columns = await db.all<{ name: string }>(sql.raw("PRAGMA table_info(works)"));
  const names = new Set(columns.map((c) => c.name));
  const additions: [string, string][] = [
    ["description", "ALTER TABLE works ADD COLUMN description text NOT NULL DEFAULT ''"],
    ["visibility", "ALTER TABLE works ADD COLUMN visibility text NOT NULL DEFAULT 'private'"],
    ["public_slug", "ALTER TABLE works ADD COLUMN public_slug text"],
    ["published_at", "ALTER TABLE works ADD COLUMN published_at integer"],
    ["show_provenance", "ALTER TABLE works ADD COLUMN show_provenance integer NOT NULL DEFAULT 1"],
    ["genre", "ALTER TABLE works ADD COLUMN genre text NOT NULL DEFAULT ''"],
    ["tags", "ALTER TABLE works ADD COLUMN tags text NOT NULL DEFAULT '[]'"],
    ["status", "ALTER TABLE works ADD COLUMN status text NOT NULL DEFAULT 'serializing'"],
    ["length_type", "ALTER TABLE works ADD COLUMN length_type text NOT NULL DEFAULT 'long'"],
  ];
  for (const [name, ddl] of additions) {
    if (!names.has(name)) await db.run(sql.raw(ddl));
  }
  const userColumns = await db.all<{ name: string }>(sql.raw("PRAGMA table_info(users)"));
  if (!new Set(userColumns.map((c) => c.name)).has("is_beta_tester")) {
    await db.run(
      sql.raw("ALTER TABLE users ADD COLUMN is_beta_tester integer NOT NULL DEFAULT 0"),
    );
    // 既存ユーザーは全員ベータ期間中の登録者（本番 migration と同じ移行）
    await db.run(sql.raw("UPDATE users SET is_beta_tester = 1"));
  }
  const unitColumns = await db.all<{ name: string }>(sql.raw("PRAGMA table_info(units)"));
  const unitNames = new Set(unitColumns.map((c) => c.name));
  if (!unitNames.has("publish_at")) {
    await db.run(sql.raw("ALTER TABLE units ADD COLUMN publish_at integer"));
  }
  if (!unitNames.has("published_at")) {
    await db.run(sql.raw("ALTER TABLE units ADD COLUMN published_at integer"));
  }
  if (!unitNames.has("visibility")) {
    await db.run(
      sql.raw("ALTER TABLE units ADD COLUMN visibility text NOT NULL DEFAULT 'private'"),
    );
    // 既存の公開中作品の話は公開として引き継ぐ（本番 migration と同じ移行）
    await db.run(
      sql.raw(
        "UPDATE units SET visibility = 'public', published_at = COALESCE(published_at, unixepoch()) " +
          "WHERE work_id IN (SELECT id FROM works WHERE visibility = 'public')",
      ),
    );
  }
}

async function createDb(): Promise<AppDb> {
  // 本番(Cloudflare Workers)は D1 バインディングを使う
  if (process.env.NODE_ENV === "production") {
    const [{ getCloudflareContext }, { drizzle }] = await Promise.all([
      import("@opennextjs/cloudflare"),
      import("drizzle-orm/d1"),
    ]);
    const ctx = await getCloudflareContext({ async: true });
    const binding = (ctx.env as Record<string, unknown>).DB;
    if (!binding) throw new Error("D1 バインディング DB が見つかりません");
    const db = drizzle(binding as Parameters<typeof drizzle>[0], { schema }) as unknown as AppDb;
    // D1 では DDL をリクエストごとに流すと 1 文ずつ往復して数秒かかるため、
    // スキーマ適用は `pnpm db:migrate`(wrangler d1 execute)で行う。
    return db;
  }

  // ローカル開発は better-sqlite3
  const [{ default: Database }, { drizzle }] = await Promise.all([
    import("better-sqlite3"),
    import("drizzle-orm/better-sqlite3"),
  ]);
  const { mkdirSync } = await import("node:fs");
  mkdirSync(".data", { recursive: true });
  const sqlite = new Database(process.env.SQLITE_PATH ?? ".data/novellm.db");
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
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
