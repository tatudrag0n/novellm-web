import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  termsAcceptedAt: integer("terms_accepted_at", { mode: "timestamp" }),
  aiMode: text("ai_mode", { enum: ["operator", "byok"] }).notNull().default("operator"),
  /** ベータ期間中に登録したユーザー（限定着せ替えの対象）。正式版後も保持する */
  isBetaTester: integer("is_beta_tester").notNull().default(0),
  createdAt: createdAt(),
});

/**
 * メールアドレス + パスワードでのログイン用の資格情報。
 * 既存の D1 の users テーブルへ列を足すと CREATE TABLE IF NOT EXISTS では反映されないため、
 * 別テーブルにして 1:1 で保持する。
 */
export const userPasswords = sqliteTable("user_passwords", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  updatedAt: updatedAt(),
});

/**
 * ユーザーの AI キー。
 * 平文キーは保存せず、AES-GCM で暗号化した payload とマスク表示用の keyMask のみ保持する。
 */
export const userApiKeys = sqliteTable(
  "user_api_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    label: text("label").notNull(),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    protocol: text("protocol").notNull(),
    kind: text("kind", { enum: ["text", "image"] }).notNull().default("text"),
    encryptedKey: text("encrypted_key").notNull(),
    keyMask: text("key_mask").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("user_api_keys_user_label_uq").on(table.userId, table.label)],
);

export const works = sqliteTable(
  "works",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    author: text("author").notNull().default(""),
    description: text("description").notNull().default(""),
    visibility: text("visibility").notNull().default("private"),
    publicSlug: text("public_slug").unique(),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    showProvenance: integer("show_provenance").notNull().default(1),
    genre: text("genre").notNull().default(""),
    lengthType: text("length_type", { enum: ["long", "short"] }).notNull().default("long"),
    tags: text("tags").notNull().default("[]"),
    status: text("status").notNull().default("serializing"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_works_user").on(table.userId, table.updatedAt)],
);

export const units = sqliteTable(
  "units",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => units.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: ["volume", "chapter", "episode", "scene"] }).notNull(),
    title: text("title").notNull().default(""),
    sortKey: text("sort_key").notNull(),
    /** 話ごとの公開状態。作品が公開中でも private の話は公開側に出ない */
    visibility: text("visibility", { enum: ["private", "public"] })
      .notNull()
      .default("private"),
    /** この話を最初に公開した時刻（非公開に戻しても記録として残す） */
    publishedAt: integer("published_at", { mode: "timestamp" }),
    /** 予約投稿。NULL は即時公開、未来日時の話は公開側に出ない */
    publishAt: integer("publish_at", { mode: "timestamp" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_units_parent").on(table.parentId, table.sortKey)],
);

export const unitDocs = sqliteTable("unit_docs", {
  unitId: text("unit_id")
    .primaryKey()
    .references(() => units.id, { onDelete: "cascade" }),
  docJson: text("doc_json").notNull(),
  plainText: text("plain_text").notNull().default(""),
  charCount: integer("char_count").notNull().default(0),
  updatedAt: updatedAt(),
});

export const docRevisions = sqliteTable(
  "doc_revisions",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    docJson: text("doc_json").notNull(),
    plainText: text("plain_text").notNull(),
    charCount: integer("char_count").notNull(),
    reason: text("reason", { enum: ["auto", "manual", "restore", "ai_adopt"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("idx_revisions_unit").on(table.unitId, table.createdAt)],
);

export const aiFindings = sqliteTable(
  "ai_findings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    mode: text("mode").notNull().default("proofread"),
    kind: text("kind").notNull(),
    quoteText: text("quote_text").notNull(),
    reason: text("reason").notNull(),
    suggestion: text("suggestion"),
    uncertainty: real("uncertainty").notNull().default(0.5),
    status: text("status", { enum: ["pending", "accepted", "rejected"] })
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
  },
  (table) => [index("idx_findings_unit").on(table.unitId, table.status, table.createdAt)],
);

export const characters = sqliteTable(
  "characters",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kana: text("kana").notNull().default(""),
    aliases: text("aliases").notNull().default("[]"),
    color: text("color"),
    role: text("role").notNull().default(""),
    age: text("age").notNull().default(""),
    appearance: text("appearance").notNull().default(""),
    personality: text("personality").notNull().default(""),
    background: text("background").notNull().default(""),
    notes: text("notes").notNull().default(""),
    isActive: integer("is_active").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_characters_work").on(table.workId, table.isActive)],
);

export const worldTerms = sqliteTable(
  "world_terms",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    reading: text("reading").notNull().default(""),
    category: text("category").notNull().default(""),
    description: text("description").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_world_terms_work").on(table.workId, table.term)],
);

export const timelinePoints = sqliteTable(
  "timeline_points",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    dateLabel: text("date_label").notNull().default(""),
    description: text("description").notNull().default(""),
    sortKey: text("sort_key").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_timeline_work").on(table.workId, table.sortKey)],
);

export const expressions = sqliteTable(
  "expressions",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    type: text("type", { enum: ["metaphor", "emotion", "scene", "action", "other"] }).notNull(),
    intensity: integer("intensity").notNull().default(3),
    emotionTags: text("emotion_tags").notNull().default("[]"),
    sceneTags: text("scene_tags").notNull().default("[]"),
    usageConditions: text("usage_conditions").notNull().default(""),
    avoidConditions: text("avoid_conditions").notNull().default(""),
    targetCharIds: text("target_char_ids").notNull().default("[]"),
    sourceMemo: text("source_memo").notNull().default(""),
    isFixed: integer("is_fixed").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_expressions_work").on(table.workId, table.type)],
);

export const expressionUsage = sqliteTable(
  "expression_usage",
  {
    id: text("id").primaryKey(),
    expressionId: text("expression_id")
      .notNull()
      .references(() => expressions.id, { onDelete: "cascade" }),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    occurredAt: integer("occurred_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    note: text("note").notNull().default(""),
  },
  (table) => [index("idx_expression_usage_expr").on(table.expressionId, table.occurredAt)],
);

export const webauthnCredentials = sqliteTable(
  "webauthn_credentials",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    transports: text("transports").notNull().default("[]"),
    createdAt: createdAt(),
  },
  (table) => [index("idx_webauthn_user").on(table.userId)],
);

export const passkeyLoginTokens = sqliteTable("passkey_login_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  usedAt: integer("used_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/**
 * 設定集(取り込んだ設定資料)。
 * AI 自動振り分けの入力元になるテキストをそのまま保持する。
 */
export const settingDocuments = sqliteTable(
  "setting_documents",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    sourceName: text("source_name").notNull().default(""),
    distributedAt: integer("distributed_at", { mode: "timestamp" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_setting_docs_work").on(table.workId, table.updatedAt)],
);

/** Stripe のサブスクリプション状態(Stripe が正、ここは表示・認可用の写し) */
export const subscriptions = sqliteTable("subscriptions", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  plan: text("plan", { enum: ["free", "light", "medium", "heavy", "nova"] })
    .notNull()
    .default("free"),
  status: text("status", {
    enum: ["active", "trialing", "past_due", "canceled", "inactive"],
  })
    .notNull()
    .default("inactive"),
  interval: text("interval", { enum: ["month", "year"] }).notNull().default("month"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  currentPeriodEnd: integer("current_period_end", { mode: "timestamp" }),
  cancelAtPeriodEnd: integer("cancel_at_period_end").notNull().default(0),
  updatedAt: updatedAt(),
});

/** Webhook の冪等性チェック用 */
export const stripeEvents = sqliteTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: createdAt(),
});

/** パスキー復旧コード(平文は保存せず SHA-256 のみ) */
export const passkeyRecoveryCodes = sqliteTable("passkey_recovery_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull().unique(),
  usedAt: integer("used_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/** 復旧コード確認後に発行する、パスキー再登録用の短命トークン */
export const passkeyRecoveryTokens = sqliteTable("passkey_recovery_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  usedAt: integer("used_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/** 簡易レート制限(固定ウィンドウ)。キーは用途 + ユーザーID / IP */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: integer("window_start").notNull().default(0),
});

/** 生成した表紙・キャラクター画像(R2 のキーを保持) */
export const workImages = sqliteTable(
  "work_images",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    characterId: text("character_id").references(() => characters.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: ["cover", "character"] }).notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    prompt: text("prompt").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [index("idx_work_images_work").on(table.workId, table.kind)],
);

/** 運営 AI の月次利用量(period は JST の YYYY-MM) */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    textTokens: integer("text_tokens").notNull().default(0),
    imageCount: integer("image_count").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    requestCount: integer("request_count").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.period] })],
);

/**
 * ルビ/圏点の振り方プリセット。
 * workId が null のものは全作品共通、値があるものはその作品専用。
 * 辞書や自動圏点語は rulesJson に JSON 文字列で保存する（D1 で JSON 型を避けるため）。
 */
export const rubyPresets = sqliteTable(
  "ruby_presets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id").references(() => works.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rubyStyle: text("ruby_style", { enum: ["kanji", "katakana", "latin", "all"] })
      .notNull()
      .default("kanji"),
    emphStyle: text("emph_style", { enum: ["dot", "circle", "open", "none"] })
      .notNull()
      .default("dot"),
    rulesJson: text("rules_json").notNull().default("{}"),
    isDefault: integer("is_default").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("idx_ruby_presets_user").on(table.userId, table.workId)],
);

/**
 * サイト全体のレイアウト設定。
 * key='global' の 1 行だけを使い、値は JSON 文字列で保存する(D1 で JSON 型を避けるため)。
 */
export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

/**
 * AI チャットの操作前バックアップ。
 * 破壊的な操作 (削除・本文の置き換え・作品削除など) の直前に、作品全体の
 * スナップショットを作品バックアップ形式 (BackupFile JSON) で保存する。
 * payload はその JSON 文字列、imagesJson は退避した画像のメタデータ配列。
 * workId は作品削除時のバックアップでも辿れるよう、作品への FK は張らない。
 */
export const aiActionBackups = sqliteTable(
  "ai_action_backups",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id"),
    label: text("label").notNull().default(""),
    reason: text("reason").notNull().default("auto"),
    payload: text("payload").notNull(),
    imagesJson: text("images_json").notNull().default("[]"),
    createdAt: createdAt(),
  },
  (table) => [index("idx_ai_backups_user_work").on(table.userId, table.workId, table.createdAt)],
);

/**
 * 本文の来歴（AI 生成度）。話ごとに段落単位の来歴セグメント列を JSON で保持する。
 * セグメントの形は lib/works/provenance-core の ParaSegment。
 */
export const docProvenance = sqliteTable("doc_provenance", {
  unitId: text("unit_id")
    .primaryKey()
    .references(() => units.id, { onDelete: "cascade" }),
  segments: text("segments").notNull().default("[]"),
  updatedAt: updatedAt(),
});

/**
 * 公開時点の証明スナップショット。公開ページの AI 度表示はこの記録に基づく。
 * 本文ハッシュと来歴の内訳を固定し、公開後の編集では上書きされない
 * （作者が公開設定を保存し直すと更新される）。
 */
export const publishedSnapshots = sqliteTable("published_snapshots", {
  workId: text("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  contentHash: text("content_hash").notNull(),
  breakdown: text("breakdown").notNull().default("{}"),
  policyVersion: text("policy_version").notNull().default("prov-1"),
  publishedAt: integer("published_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** 日次 PV 集計。unitId = "" は作品ページ自体の閲覧 */
export const pageViews = sqliteTable(
  "page_views",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    unitId: text("unit_id").notNull().default(""),
    date: text("date").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    uniqueIndex("idx_page_views_unique").on(table.workId, table.unitId, table.date),
    index("idx_page_views_date").on(table.date),
  ],
);

export const workLikes = sqliteTable(
  "work_likes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.workId] })],
);

/** 作品への5段階評価（星1〜5）。1ユーザー1作品1評価で、上書き・取り消し可能 */
export const workRatings = sqliteTable(
  "work_ratings",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.workId] }),
    index("idx_work_ratings_work").on(table.workId),
  ],
);

export const unitLikes = sqliteTable(
  "unit_likes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.unitId] })],
);

export const bookmarks = sqliteTable(
  "bookmarks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.workId] }),
    index("idx_bookmarks_work").on(table.workId),
  ],
);

export const follows = sqliteTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.authorId] }),
    index("idx_follows_author").on(table.authorId),
  ],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    unitId: text("unit_id").references(() => units.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    body: text("body").notNull(),
    hidden: integer("hidden").notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [index("idx_comments_work").on(table.workId, table.unitId, table.createdAt)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    workId: text("work_id").references(() => works.id, { onDelete: "cascade" }),
    unitId: text("unit_id"),
    message: text("message").notNull().default(""),
    isRead: integer("is_read").notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [index("idx_notifications_user").on(table.userId, table.isRead, table.createdAt)],
);

/** 近況ノート。workId があれば作品紐づき、無ければ作者の近況 */
export const activityPosts = sqliteTable(
  "activity_posts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id").references(() => works.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_activity_user").on(table.userId, table.createdAt),
    index("idx_activity_work").on(table.workId, table.createdAt),
  ],
);

export const dialogueSessions = sqliteTable(
  "dialogue_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    characterIds: text("character_ids").notNull().default("[]"),
    situation: text("situation").notNull().default(""),
    lines: text("lines").notNull().default("[]"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("idx_dialogue_work").on(table.workId, table.updatedAt),
    index("idx_dialogue_user").on(table.userId, table.updatedAt),
  ],
);

/** AIチャットの会話履歴。ユーザー×作品で1件、メッセージ列はJSONで保持する */
export const workChatHistories = sqliteTable(
  "work_chat_histories",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    messages: text("messages").notNull().default("[]"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.workId] })],
);
