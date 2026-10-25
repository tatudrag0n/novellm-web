import {
  type AnyPgColumn,
  index,
  integer,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * ユーザーの AI キー。
 * 平文キーは保存せず、AES-256-GCM で暗号化した payload とマスク表示用の keyMask のみ保持する。
 */
export const userApiKeys = pgTable(
  "user_api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    label: text("label").notNull(),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    protocol: text("protocol").notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    keyMask: text("key_mask").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_api_keys_user_label_uq").on(table.userId, table.label)],
);

export const works = pgTable(
  "works",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    author: text("author").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_works_user").on(table.userId, table.updatedAt)],
);

export const units = pgTable(
  "units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => units.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: ["volume", "chapter", "episode", "scene"] }).notNull(),
    title: text("title").notNull().default(""),
    sortKey: text("sort_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_units_parent").on(table.parentId, table.sortKey)],
);

export const unitDocs = pgTable("unit_docs", {
  unitId: uuid("unit_id")
    .primaryKey()
    .references(() => units.id, { onDelete: "cascade" }),
  docJson: text("doc_json").notNull(),
  plainText: text("plain_text").notNull().default(""),
  charCount: integer("char_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const docRevisions = pgTable(
  "doc_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    docJson: text("doc_json").notNull(),
    plainText: text("plain_text").notNull(),
    charCount: integer("char_count").notNull(),
    reason: text("reason", { enum: ["auto", "manual", "restore", "ai_adopt"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_revisions_unit").on(table.unitId, table.createdAt)],
);

export const aiFindings = pgTable(
  "ai_findings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_findings_unit").on(table.unitId, table.status, table.createdAt)],
);

export const characters = pgTable(
  "characters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id")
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_characters_work").on(table.workId, table.isActive)],
);

export const worldTerms = pgTable(
  "world_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    reading: text("reading").notNull().default(""),
    category: text("category").notNull().default(""),
    description: text("description").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_world_terms_work").on(table.workId, table.term)],
);

export const timelinePoints = pgTable(
  "timeline_points",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    dateLabel: text("date_label").notNull().default(""),
    description: text("description").notNull().default(""),
    sortKey: text("sort_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_timeline_work").on(table.workId, table.sortKey)],
);

export const expressions = pgTable(
  "expressions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id")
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_expressions_work").on(table.workId, table.type)],
);

export const expressionUsage = pgTable(
  "expression_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expressionId: uuid("expression_id")
      .notNull()
      .references(() => expressions.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note").notNull().default(""),
  },
  (table) => [index("idx_expression_usage_expr").on(table.expressionId, table.occurredAt)],
);
