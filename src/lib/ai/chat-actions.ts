import { z } from "zod";
import {
  createCharacter,
  listCharacters,
  updateCharacter,
  type CharacterRow,
} from "@/lib/characters/store";
import { characterInputSchema } from "@/lib/characters/validate";
import {
  createSettingDocument,
  listSettingDocuments,
  updateSettingDocument,
  type SettingDocumentRow,
} from "@/lib/settings/store";
import { settingDocumentSchema } from "@/lib/settings/validate";
import {
  createTerm,
  createTimelinePoint,
  listTerms,
  listTimeline,
  updateTerm,
  updateTimelinePoint,
  type TimelinePointRow,
  type WorldTermRow,
} from "@/lib/world/store";
import { timelinePointInputSchema, worldTermInputSchema } from "@/lib/world/validate";

/** 1 回の応答で反映する操作の上限。暴走して大量に書き換わらないようにする */
export const MAX_CHAT_ACTIONS = 10;

/** 数字で返ってきても文字列として受け取る（年齢・強度などの表記ゆれ対策） */
function textField(max: number) {
  return z.preprocess(
    (value) => (typeof value === "number" || typeof value === "boolean" ? String(value) : value),
    z.string().max(max),
  );
}

/** 別名は配列でも「A、B」の文字列でも受け取る */
const aliasesField = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value
          .split(/[、,，・/]/)
          .map((item) => item.trim())
          .filter((item) => item !== "")
      : value,
  z.array(z.string().max(100)).max(20),
);

const characterFieldsSchema = z.object({
  kana: textField(100).optional(),
  color: textField(20).optional(),
  role: textField(100).optional(),
  age: textField(100).optional(),
  appearance: textField(5_000).optional(),
  personality: textField(5_000).optional(),
  background: textField(5_000).optional(),
  aliases: aliasesField.optional(),
  notes: textField(5_000).optional(),
});

const termFieldsSchema = z.object({
  reading: textField(200).optional(),
  category: textField(100).optional(),
  description: textField(10_000).optional(),
  notes: textField(5_000).optional(),
});

const timelineFieldsSchema = z.object({
  dateLabel: textField(100).optional(),
  description: textField(10_000).optional(),
});

export const chatActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("character.create"),
    name: z.string().trim().min(1).max(100),
    fields: characterFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("character.update"),
    name: z.string().trim().min(1).max(100),
    newName: z.string().trim().min(1).max(100).optional(),
    fields: characterFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("term.create"),
    term: z.string().trim().min(1).max(200),
    fields: termFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("term.update"),
    term: z.string().trim().min(1).max(200),
    newTerm: z.string().trim().min(1).max(200).optional(),
    fields: termFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("timeline.create"),
    title: z.string().trim().min(1).max(200),
    fields: timelineFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("timeline.update"),
    title: z.string().trim().min(1).max(200),
    newTitle: z.string().trim().min(1).max(200).optional(),
    fields: timelineFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("setting_document.create"),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(200_000).optional(),
  }),
  z.object({
    type: z.literal("setting_document.update"),
    title: z.string().trim().min(1).max(200),
    newTitle: z.string().trim().min(1).max(200).optional(),
    body: z.string().max(200_000).optional(),
  }),
]);

export type ChatAction = z.infer<typeof chatActionSchema>;

/** 設定への反映結果。UI はこれをそのまま一覧表示する */
export interface ChatActionResult {
  type: ChatAction["type"] | "unknown";
  label: string;
  ok: boolean;
  detail?: string;
}

const CHARACTER_FIELD_LABELS: Record<string, string> = {
  kana: "よみ",
  color: "色",
  role: "役割",
  age: "年齢",
  appearance: "外見",
  personality: "性格",
  background: "背景",
  aliases: "別名",
  notes: "メモ",
};

const TERM_FIELD_LABELS: Record<string, string> = {
  reading: "よみ",
  category: "分類",
  description: "説明",
  notes: "メモ",
};

const TIMELINE_FIELD_LABELS: Record<string, string> = {
  dateLabel: "時期",
  description: "説明",
};

function normalizeKey(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

function trimField(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map((item) => (typeof item === "string" ? item.trim() : item));
  return value;
}

/** 空文字や空配列は「変更なし」として落とす */
function compactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(fields)) {
    const value = trimField(raw);
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value === "") continue;
    if (Array.isArray(value) && value.length === 0) continue;
    result[key] = value;
  }
  return result;
}

const TYPE_ALIASES: Record<string, ChatAction["type"]> = {
  "character.create": "character.create",
  "character.add": "character.create",
  "character.new": "character.create",
  "character.update": "character.update",
  "character.edit": "character.update",
  "term.create": "term.create",
  "term.add": "term.create",
  "worldterm.create": "term.create",
  "worldterm.add": "term.create",
  "term.update": "term.update",
  "worldterm.update": "term.update",
  "timeline.create": "timeline.create",
  "timeline.add": "timeline.create",
  "timeline.update": "timeline.update",
  "settingdocument.create": "setting_document.create",
  "setting_document.create": "setting_document.create",
  "document.create": "setting_document.create",
  "settingdocument.update": "setting_document.update",
  "setting_document.update": "setting_document.update",
  "document.update": "setting_document.update",
  "人物追加": "character.create",
  "人物作成": "character.create",
  "人物登録": "character.create",
  "人物更新": "character.update",
  "人物変更": "character.update",
  "用語追加": "term.create",
  "用語登録": "term.create",
  "用語更新": "term.update",
  "年表追加": "timeline.create",
  "年表更新": "timeline.update",
  "設定資料追加": "setting_document.create",
  "設定資料更新": "setting_document.update",
  "資料追加": "setting_document.create",
  "資料更新": "setting_document.update",
};

function coerceType(raw: unknown): ChatAction["type"] | null {
  if (typeof raw !== "string") return null;
  const direct = TYPE_ALIASES[raw];
  if (direct) return direct;
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (
    TYPE_ALIASES[normalized] ??
    TYPE_ALIASES[normalized.replace(/_/g, ".")] ??
    TYPE_ALIASES[normalized.replace(/_/g, "")] ??
    null
  );
}

const SNAKE_TO_CAMEL: Record<string, string> = {
  new_name: "newName",
  new_term: "newTerm",
  new_title: "newTitle",
  date_label: "dateLabel",
  source_name: "sourceName",
};

function camelizeKeys(source: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    result[SNAKE_TO_CAMEL[key] ?? key] = value;
  }
  return result;
}

const FIELD_KEYS: Record<string, string[]> = {
  character: ["kana", "color", "role", "age", "appearance", "personality", "background", "aliases", "notes"],
  term: ["reading", "category", "description", "notes"],
  timeline: ["dateLabel", "description"],
};

const TARGET_KEY: Record<string, string> = {
  character: "name",
  term: "term",
  timeline: "title",
  setting_document: "title",
};

const NEW_KEY: Record<string, string> = {
  character: "newName",
  term: "newTerm",
  timeline: "newTitle",
  setting_document: "newTitle",
};

/**
 * LLM の出力は表記のゆれが大きいので、検証前に形をそろえる。
 * - type の別名 (character_add / 人物更新 など) を正規化
 * - fields / changes / トップレベルのフィールドを 1 か所にまとめる
 * - target / rename のような言い換えを吸収
 */
function normalizeRawAction(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const item = camelizeKeys(raw as Record<string, unknown>);
  const type = coerceType(item.type);
  if (!type) return raw;
  item.type = type;
  const entity = type.split(".")[0]!;
  const targetKey = TARGET_KEY[entity] ?? "name";

  if (item[targetKey] === undefined && typeof item.target === "string") {
    item[targetKey] = item.target;
  }

  const newKey = NEW_KEY[entity] ?? "newName";
  if (item[newKey] === undefined) {
    for (const alias of ["rename", "renamed", "new", "after"]) {
      if (typeof item[alias] === "string") {
        item[newKey] = item[alias];
        break;
      }
    }
  }

  const nested =
    (item.fields && typeof item.fields === "object" && !Array.isArray(item.fields)
      ? (item.fields as Record<string, unknown>)
      : null) ??
    (item.changes && typeof item.changes === "object" && !Array.isArray(item.changes)
      ? (item.changes as Record<string, unknown>)
      : null);

  if (entity === "setting_document") {
    if (item.body === undefined) {
      for (const alias of ["body", "content", "text", "description"]) {
        const value = item[alias] ?? nested?.[alias];
        if (typeof value === "string") {
          item.body = value;
          break;
        }
      }
    }
    return item;
  }

  const fieldKeys = FIELD_KEYS[entity] ?? [];
  const flat: Record<string, unknown> = {};
  for (const key of fieldKeys) {
    if (item[key] !== undefined) flat[key] = item[key];
  }
  item.fields = compactFields(camelizeKeys({ ...(nested ?? {}), ...flat }));
  return item;
}

interface ParsedPayload {
  actions: ChatAction[];
  /** 形式が合わずに捨てた操作の数。UI に「解釈できなかった」と伝えるために使う */
  invalid: number;
}

function parseActionPayload(raw: string): ParsedPayload | null {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim());
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const actions = (data as { actions?: unknown }).actions;
  if (!Array.isArray(actions)) return null;
  const result: ChatAction[] = [];
  let invalid = 0;
  for (const item of actions.slice(0, MAX_CHAT_ACTIONS)) {
    const parsed = chatActionSchema.safeParse(normalizeRawAction(item));
    if (parsed.success) result.push(parsed.data);
    else invalid += 1;
  }
  return { actions: result, invalid };
}

const FENCE_RE = /```([a-zA-Z_-]*)[ \t]*\r?\n?([\s\S]*?)```/g;

/**
 * AI の返答から設定操作ブロックを抜き出す。
 * ```novellm / ```json のフェンスと、本文全体が JSON の場合に対応する。
 */
export function extractChatActions(text: string): {
  text: string;
  actions: ChatAction[];
  invalid: number;
} {
  const actions: ChatAction[] = [];
  let invalid = 0;
  const withoutBlock = text.replace(FENCE_RE, (whole, language: string, body: string) => {
    const lang = language.toLowerCase();
    if (lang !== "" && lang !== "novellm" && lang !== "json") return whole;
    const parsed = parseActionPayload(body);
    if (!parsed) return whole;
    actions.push(...parsed.actions);
    invalid += parsed.invalid;
    return "";
  });

  const trimmed = withoutBlock.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const parsed = parseActionPayload(trimmed);
    if (parsed) {
      return {
        text: "",
        actions: parsed.actions.slice(0, MAX_CHAT_ACTIONS),
        invalid: parsed.invalid,
      };
    }
  }

  return {
    text: withoutBlock.replace(/\n{3,}/g, "\n\n").trim(),
    actions: actions.slice(0, MAX_CHAT_ACTIONS),
    invalid,
  };
}

export function actionLabel(action: ChatAction): string {
  switch (action.type) {
    case "character.create":
      return `人物「${action.name}」を追加`;
    case "character.update":
      return `人物「${action.name}」を更新`;
    case "term.create":
      return `用語「${action.term}」を追加`;
    case "term.update":
      return `用語「${action.term}」を更新`;
    case "timeline.create":
      return `年表「${action.title}」を追加`;
    case "timeline.update":
      return `年表「${action.title}」を更新`;
    case "setting_document.create":
      return `設定資料「${action.title}」を追加`;
    case "setting_document.update":
      return `設定資料「${action.title}」を更新`;
  }
}

function describeChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  labels: Record<string, string>,
): string {
  const lines: string[] = [];
  for (const [key, label] of Object.entries(labels)) {
    if (!(key in after)) continue;
    const prev = before[key];
    const next = after[key];
    const prevText = Array.isArray(prev) ? prev.join("、") : `${prev ?? ""}`;
    const nextText = Array.isArray(next) ? next.join("、") : `${next ?? ""}`;
    if (prevText === nextText) continue;
    lines.push(prevText === "" ? `${label}: ${nextText}` : `${label}: ${prevText} → ${nextText}`);
  }
  return lines.join(" / ");
}

interface StoreCache {
  characters?: CharacterRow[];
  terms?: WorldTermRow[];
  timeline?: TimelinePointRow[];
  documents?: SettingDocumentRow[];
}

function matchesCharacter(row: CharacterRow, key: string): boolean {
  return [row.name, row.kana, ...row.aliases].some((value) => value !== "" && normalizeKey(value) === key);
}

async function loadCharacters(cache: StoreCache, userId: string, workId: string): Promise<CharacterRow[]> {
  cache.characters ??= await listCharacters(userId, workId);
  return cache.characters;
}

async function loadTerms(cache: StoreCache, userId: string, workId: string): Promise<WorldTermRow[]> {
  cache.terms ??= await listTerms(userId, workId);
  return cache.terms;
}

async function loadTimeline(cache: StoreCache, userId: string, workId: string): Promise<TimelinePointRow[]> {
  cache.timeline ??= await listTimeline(userId, workId);
  return cache.timeline;
}

async function loadDocuments(cache: StoreCache, userId: string, workId: string): Promise<SettingDocumentRow[]> {
  cache.documents ??= await listSettingDocuments(userId, workId);
  return cache.documents;
}

async function runAction(
  cache: StoreCache,
  userId: string,
  workId: string,
  action: ChatAction,
): Promise<string | undefined> {
  switch (action.type) {
    case "character.create": {
      const characters = await loadCharacters(cache, userId, workId);
      const key = normalizeKey(action.name);
      if (characters.some((row) => matchesCharacter(row, key))) {
        throw new Error(`人物「${action.name}」は既に登録されています`);
      }
      const input = characterInputSchema.safeParse({
        name: action.name,
        ...compactFields(action.fields ?? {}),
      });
      if (!input.success) {
        throw new Error(`人物「${action.name}」の内容が不正です(文字数などを確認してください)`);
      }
      const created = await createCharacter(userId, workId, input.data);
      cache.characters = [...(cache.characters ?? []), created];
      return describeChanges({}, compactFields(action.fields ?? {}), CHARACTER_FIELD_LABELS) || undefined;
    }
    case "character.update": {
      const characters = await loadCharacters(cache, userId, workId);
      const key = normalizeKey(action.name);
      const matches = characters.filter((row) => matchesCharacter(row, key));
      if (matches.length === 0) throw new Error(`人物「${action.name}」が見つかりません`);
      if (matches.length > 1) throw new Error(`人物「${action.name}」に一致する項目が複数あります`);
      const current = matches[0]!;
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newName === undefined) {
        throw new Error(`人物「${action.name}」の変更内容がありません`);
      }
      const nextName = action.newName ?? current.name;
      if (normalizeKey(nextName) !== key && characters.some((row) => row.id !== current.id && matchesCharacter(row, normalizeKey(nextName)))) {
        throw new Error(`人物「${nextName}」は既に登録されています`);
      }
      const input = characterInputSchema.safeParse({
        name: nextName,
        kana: changed.kana ?? current.kana,
        color: changed.color ?? current.color,
        role: changed.role ?? current.role,
        age: changed.age ?? current.age,
        appearance: changed.appearance ?? current.appearance,
        personality: changed.personality ?? current.personality,
        background: changed.background ?? current.background,
        aliases: changed.aliases ?? current.aliases,
        notes: changed.notes ?? current.notes,
      });
      if (!input.success) {
        throw new Error(`人物「${action.name}」の内容が不正です(文字数などを確認してください)`);
      }
      const updated = await updateCharacter(userId, current.id, input.data);
      cache.characters = (cache.characters ?? []).map((row) => (row.id === updated.id ? updated : row));
      return describeChanges({ ...current }, changed, CHARACTER_FIELD_LABELS) || undefined;
    }
    case "term.create": {
      const terms = await loadTerms(cache, userId, workId);
      const key = normalizeKey(action.term);
      if (terms.some((row) => normalizeKey(row.term) === key)) {
        throw new Error(`用語「${action.term}」は既に登録されています`);
      }
      const input = worldTermInputSchema.safeParse({
        term: action.term,
        ...compactFields(action.fields ?? {}),
      });
      if (!input.success) throw new Error(`用語「${action.term}」の内容が不正です`);
      const created = await createTerm(userId, workId, input.data);
      cache.terms = [...(cache.terms ?? []), created];
      return describeChanges({}, compactFields(action.fields ?? {}), TERM_FIELD_LABELS) || undefined;
    }
    case "term.update": {
      const terms = await loadTerms(cache, userId, workId);
      const key = normalizeKey(action.term);
      const matches = terms.filter((row) => normalizeKey(row.term) === key);
      if (matches.length === 0) throw new Error(`用語「${action.term}」が見つかりません`);
      if (matches.length > 1) throw new Error(`用語「${action.term}」に一致する項目が複数あります`);
      const current = matches[0]!;
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newTerm === undefined) {
        throw new Error(`用語「${action.term}」の変更内容がありません`);
      }
      const nextTerm = action.newTerm ?? current.term;
      if (
        normalizeKey(nextTerm) !== key &&
        terms.some((row) => row.id !== current.id && normalizeKey(row.term) === normalizeKey(nextTerm))
      ) {
        throw new Error(`用語「${nextTerm}」は既に登録されています`);
      }
      const input = worldTermInputSchema.safeParse({
        term: nextTerm,
        reading: changed.reading ?? current.reading,
        category: changed.category ?? current.category,
        description: changed.description ?? current.description,
        notes: changed.notes ?? current.notes,
      });
      if (!input.success) throw new Error(`用語「${action.term}」の内容が不正です`);
      const updated = await updateTerm(userId, current.id, input.data);
      cache.terms = (cache.terms ?? []).map((row) => (row.id === updated.id ? updated : row));
      return describeChanges({ ...current }, changed, TERM_FIELD_LABELS) || undefined;
    }
    case "timeline.create": {
      const points = await loadTimeline(cache, userId, workId);
      const key = normalizeKey(action.title);
      if (points.some((row) => normalizeKey(row.title) === key)) {
        throw new Error(`年表「${action.title}」は既に登録されています`);
      }
      const input = timelinePointInputSchema.safeParse({
        title: action.title,
        ...compactFields(action.fields ?? {}),
      });
      if (!input.success) throw new Error(`年表「${action.title}」の内容が不正です`);
      const created = await createTimelinePoint(userId, workId, input.data);
      cache.timeline = [...(cache.timeline ?? []), created];
      return describeChanges({}, compactFields(action.fields ?? {}), TIMELINE_FIELD_LABELS) || undefined;
    }
    case "timeline.update": {
      const points = await loadTimeline(cache, userId, workId);
      const key = normalizeKey(action.title);
      const matches = points.filter((row) => normalizeKey(row.title) === key);
      if (matches.length === 0) throw new Error(`年表「${action.title}」が見つかりません`);
      if (matches.length > 1) throw new Error(`年表「${action.title}」に一致する項目が複数あります`);
      const current = matches[0]!;
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newTitle === undefined) {
        throw new Error(`年表「${action.title}」の変更内容がありません`);
      }
      const nextTitle = action.newTitle ?? current.title;
      if (
        normalizeKey(nextTitle) !== key &&
        points.some((row) => row.id !== current.id && normalizeKey(row.title) === normalizeKey(nextTitle))
      ) {
        throw new Error(`年表「${nextTitle}」は既に登録されています`);
      }
      const input = timelinePointInputSchema.safeParse({
        title: nextTitle,
        dateLabel: changed.dateLabel ?? current.dateLabel,
        description: changed.description ?? current.description,
      });
      if (!input.success) throw new Error(`年表「${action.title}」の内容が不正です`);
      const updated = await updateTimelinePoint(userId, current.id, input.data);
      cache.timeline = (cache.timeline ?? []).map((row) => (row.id === updated.id ? updated : row));
      const detail = describeChanges({ ...current }, { ...changed, ...(action.newTitle ? { title: action.newTitle } : {}) }, {
        ...TIMELINE_FIELD_LABELS,
        title: "見出し",
      });
      return detail || undefined;
    }
    case "setting_document.create": {
      const documents = await loadDocuments(cache, userId, workId);
      const key = normalizeKey(action.title);
      if (documents.some((row) => normalizeKey(row.title) === key)) {
        throw new Error(`設定資料「${action.title}」は既にあります`);
      }
      const input = settingDocumentSchema.safeParse({
        title: action.title,
        body: action.body ?? "",
        sourceName: "AIチャット",
      });
      if (!input.success) throw new Error(`設定資料「${action.title}」の内容が不正です`);
      const created = await createSettingDocument(userId, workId, input.data);
      cache.documents = [created, ...(cache.documents ?? [])];
      return `${created.body.length.toLocaleString()}文字`;
    }
    case "setting_document.update": {
      const documents = await loadDocuments(cache, userId, workId);
      const key = normalizeKey(action.title);
      const matches = documents.filter((row) => normalizeKey(row.title) === key);
      if (matches.length === 0) throw new Error(`設定資料「${action.title}」が見つかりません`);
      if (matches.length > 1) throw new Error(`設定資料「${action.title}」が複数あります`);
      const current = matches[0]!;
      const nextTitle = action.newTitle ?? current.title;
      if (action.body === undefined && action.newTitle === undefined) {
        throw new Error(`設定資料「${action.title}」の変更内容がありません`);
      }
      const input = settingDocumentSchema.safeParse({
        title: nextTitle,
        body: action.body ?? current.body,
        sourceName: current.sourceName,
      });
      if (!input.success) throw new Error(`設定資料「${action.title}」の内容が不正です`);
      const updated = await updateSettingDocument(userId, current.id, input.data);
      cache.documents = (cache.documents ?? []).map((row) => (row.id === updated.id ? updated : row));
      const parts: string[] = [];
      if (action.newTitle) parts.push(`タイトル: ${current.title} → ${updated.title}`);
      if (action.body !== undefined) parts.push(`本文を更新(${updated.body.length.toLocaleString()}文字)`);
      return parts.join(" / ");
    }
  }
}

/**
 * AI が返した設定操作を実際に保存する。
 * 作品の所有権は各ストアの関数で確認される。
 */
export async function applyChatActions(
  userId: string,
  workId: string,
  actions: readonly ChatAction[],
): Promise<ChatActionResult[]> {
  const cache: StoreCache = {};
  const results: ChatActionResult[] = [];
  for (const action of actions.slice(0, MAX_CHAT_ACTIONS)) {
    const label = actionLabel(action);
    try {
      const detail = await runAction(cache, userId, workId, action);
      results.push({ type: action.type, label, ok: true, detail });
    } catch (e) {
      results.push({ type: action.type, label, ok: false, detail: (e as Error).message });
    }
  }
  return results;
}

/** UI 表示用に、反映結果を 1 行へまとめる */
export function summarizeChatActions(results: readonly ChatActionResult[]): string {
  const applied = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  const lines = applied.map((result) => `・${result.label}${result.detail ? `(${result.detail})` : ""}`);
  if (failed.length > 0) {
    lines.push(...failed.map((result) => `・${result.label} … ${result.detail ?? "失敗しました"}`));
  }
  return lines.join("\n");
}
