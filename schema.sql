CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    name text,
    terms_accepted_at integer,
    ai_mode text NOT NULL DEFAULT 'operator',
    is_beta_tester integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS user_passwords (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash text NOT NULL,
    updated_at integer NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS user_api_keys (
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
  );

CREATE UNIQUE INDEX IF NOT EXISTS user_api_keys_user_label_uq
    ON user_api_keys (user_id, label);

CREATE TABLE IF NOT EXISTS works (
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
  );

CREATE INDEX IF NOT EXISTS idx_works_user ON works (user_id, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_works_public_slug ON works (public_slug);

CREATE TABLE IF NOT EXISTS units (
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
  );

CREATE INDEX IF NOT EXISTS idx_units_parent ON units (parent_id, sort_key);

CREATE TABLE IF NOT EXISTS unit_docs (
    unit_id text PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
    doc_json text NOT NULL,
    plain_text text NOT NULL DEFAULT '',
    char_count integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS doc_revisions (
    id text PRIMARY KEY,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    doc_json text NOT NULL,
    plain_text text NOT NULL,
    char_count integer NOT NULL,
    reason text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_revisions_unit ON doc_revisions (unit_id, created_at);

CREATE TABLE IF NOT EXISTS ai_findings (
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
  );

CREATE INDEX IF NOT EXISTS idx_findings_unit ON ai_findings (unit_id, status, created_at);

CREATE TABLE IF NOT EXISTS characters (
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
  );

CREATE INDEX IF NOT EXISTS idx_characters_work ON characters (work_id, is_active);

CREATE TABLE IF NOT EXISTS world_terms (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    term text NOT NULL,
    reading text NOT NULL DEFAULT '',
    category text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_world_terms_work ON world_terms (work_id, term);

CREATE TABLE IF NOT EXISTS timeline_points (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title text NOT NULL,
    date_label text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    sort_key text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_timeline_work ON timeline_points (work_id, sort_key);

CREATE TABLE IF NOT EXISTS expressions (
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
  );

CREATE INDEX IF NOT EXISTS idx_expressions_work ON expressions (work_id, type);

CREATE TABLE IF NOT EXISTS expression_usage (
    id text PRIMARY KEY,
    expression_id text NOT NULL REFERENCES expressions(id) ON DELETE CASCADE,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    occurred_at integer NOT NULL DEFAULT (unixepoch()),
    note text NOT NULL DEFAULT ''
  );

CREATE INDEX IF NOT EXISTS idx_expression_usage_expr ON expression_usage (expression_id, occurred_at);

CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key text NOT NULL,
    counter integer NOT NULL DEFAULT 0,
    transports text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_webauthn_user ON webauthn_credentials (user_id);

CREATE TABLE IF NOT EXISTS passkey_login_tokens (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at integer NOT NULL,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS setting_documents (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    source_name text NOT NULL DEFAULT '',
    distributed_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_setting_docs_work ON setting_documents (work_id, updated_at);

CREATE TABLE IF NOT EXISTS subscriptions (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan text NOT NULL DEFAULT 'free',
    status text NOT NULL DEFAULT 'inactive',
    interval text NOT NULL DEFAULT 'month',
    stripe_customer_id text,
    stripe_subscription_id text,
    current_period_end integer,
    cancel_at_period_end integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS stripe_events (
    id text PRIMARY KEY,
    type text NOT NULL,
    processed_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS passkey_recovery_codes (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash text NOT NULL UNIQUE,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS passkey_recovery_tokens (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at integer NOT NULL,
    used_at integer,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS rate_limits (
    key text PRIMARY KEY,
    count integer NOT NULL DEFAULT 0,
    window_start integer NOT NULL DEFAULT 0
  );

CREATE TABLE IF NOT EXISTS work_images (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    character_id text REFERENCES characters(id) ON DELETE CASCADE,
    kind text NOT NULL,
    storage_key text NOT NULL,
    mime_type text NOT NULL,
    prompt text NOT NULL DEFAULT '',
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_work_images_work ON work_images (work_id, kind);

CREATE TABLE IF NOT EXISTS ai_usage (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period text NOT NULL,
    text_tokens integer NOT NULL DEFAULT 0,
    image_count integer NOT NULL DEFAULT 0,
    cost_usd real NOT NULL DEFAULT 0,
    request_count integer NOT NULL DEFAULT 0,
    updated_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, period)
  );

CREATE TABLE IF NOT EXISTS ruby_presets (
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
  );

CREATE INDEX IF NOT EXISTS idx_ruby_presets_user ON ruby_presets (user_id, work_id);

CREATE TABLE IF NOT EXISTS site_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );


CREATE TABLE IF NOT EXISTS ai_action_backups (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text,
    label text NOT NULL DEFAULT '',
    reason text NOT NULL DEFAULT 'auto',
    payload text NOT NULL,
    images_json text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_ai_backups_user_work ON ai_action_backups (user_id, work_id, created_at);

CREATE TABLE IF NOT EXISTS doc_provenance (
    unit_id text PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
    segments text NOT NULL DEFAULT '[]',
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS published_snapshots (
    work_id text PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
    content_hash text NOT NULL,
    breakdown text NOT NULL DEFAULT '{}',
    policy_version text NOT NULL DEFAULT 'prov-1',
    published_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE TABLE IF NOT EXISTS page_views (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    unit_id text NOT NULL DEFAULT '',
    date text NOT NULL,
    count integer NOT NULL DEFAULT 0
  );
CREATE UNIQUE INDEX IF NOT EXISTS idx_page_views_unique ON page_views (work_id, unit_id, date);
CREATE INDEX IF NOT EXISTS idx_page_views_date ON page_views (date);

CREATE TABLE IF NOT EXISTS work_likes (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  );

CREATE TABLE IF NOT EXISTS work_ratings (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    score integer NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    updated_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  );

CREATE INDEX IF NOT EXISTS idx_work_ratings_work ON work_ratings (work_id);

CREATE TABLE IF NOT EXISTS unit_likes (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, unit_id)
  );

CREATE TABLE IF NOT EXISTS bookmarks (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, work_id)
  );
CREATE INDEX IF NOT EXISTS idx_bookmarks_work ON bookmarks (work_id);

CREATE TABLE IF NOT EXISTS follows (
    follower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at integer NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (follower_id, author_id)
  );
CREATE INDEX IF NOT EXISTS idx_follows_author ON follows (author_id);

CREATE TABLE IF NOT EXISTS comments (
    id text PRIMARY KEY,
    work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    unit_id text REFERENCES units(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id text REFERENCES comments(id) ON DELETE CASCADE,
    body text NOT NULL,
    hidden integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );
CREATE INDEX IF NOT EXISTS idx_comments_work ON comments (work_id, unit_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL,
    work_id text REFERENCES works(id) ON DELETE CASCADE,
    unit_id text,
    message text NOT NULL DEFAULT '',
    is_read integer NOT NULL DEFAULT 0,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, created_at);

CREATE TABLE IF NOT EXISTS activity_posts (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text REFERENCES works(id) ON DELETE CASCADE,
    body text NOT NULL,
    created_at integer NOT NULL DEFAULT (unixepoch())
  );
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_posts (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_work ON activity_posts (work_id, created_at);

CREATE TABLE IF NOT EXISTS dialogue_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  character_ids text NOT NULL DEFAULT '[]',
  situation text NOT NULL DEFAULT '',
  lines text NOT NULL DEFAULT '[]',
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_dialogue_work ON dialogue_sessions (work_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dialogue_user ON dialogue_sessions (user_id, updated_at);
CREATE TABLE IF NOT EXISTS work_chat_histories (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  messages text NOT NULL DEFAULT '[]',
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
);
