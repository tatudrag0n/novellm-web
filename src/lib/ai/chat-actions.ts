import { z } from "zod";
import { countWorks, getEffectivePlan, planLimits } from "@/lib/billing/store";
import { PLANS } from "@/lib/billing/plans";
import {
  createCharacter,
  deleteCharacter,
  listCharacters,
  updateCharacter,
  type CharacterRow,
} from "@/lib/characters/store";
import { characterInputSchema } from "@/lib/characters/validate";
import {
  createExpression,
  deleteExpression,
  listExpressions,
  updateExpression,
  type ExpressionRow,
} from "@/lib/expressions/store";
import { expressionInputSchema } from "@/lib/expressions/validate";
import { deleteWorkImage, listImagesForWork, type WorkImageRow } from "@/lib/images/store";
import { getWorkLayout, saveWorkLayout } from "@/lib/layout/repository";
import { normalizeLayout, type WorkLayout } from "@/lib/layout/types";
import {
  createRubyPreset,
  deleteRubyPreset,
  listRubyPresets,
  updateRubyPreset,
} from "@/lib/ruby/store";
import type { RubyPreset } from "@/lib/ruby/types";
import {
  createSettingDocument,
  deleteSettingDocument,
  listSettingDocuments,
  updateSettingDocument,
  type SettingDocumentRow,
} from "@/lib/settings/store";
import { settingDocumentSchema } from "@/lib/settings/validate";
import {
  createTerm,
  createTimelinePoint,
  deleteTerm,
  deleteTimelinePoint,
  listTerms,
  listTimeline,
  updateTerm,
  updateTimelinePoint,
  type TimelinePointRow,
  type WorldTermRow,
} from "@/lib/world/store";
import { timelinePointInputSchema, worldTermInputSchema } from "@/lib/world/validate";
import {
  createUnit,
  createWork,
  deleteUnit,
  deleteWork,
  getDoc,
  getWork,
  listRevisions,
  listUnits,
  moveUnit,
  restoreRevision,
  saveDoc,
  updateUnitTitle,
  updateWork,
  type UnitRow,
} from "@/lib/works/store";
import {
  createAiBackup,
  listAiBackups,
  restoreAiBackup,
  type AiBackupRow,
} from "./action-backup";
import { appendTextToDocJson, plainTextToDocJson } from "./doc-text-convert";

/** 1 回の応答で反映する操作の上限。暴走して大量に書き換わらないようにする */
export const MAX_CHAT_ACTIONS = 20;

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

/** 文字列配列。カンマ区切り文字列でも受け取る */
const stringListField = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value
          .split(/[、,，・/]/)
          .map((item) => item.trim())
          .filter((item) => item !== "")
      : value,
  z.array(z.string().max(100)).max(30),
);

const clearField = z.array(z.string().max(50)).max(20).optional();

const expressionFieldsSchema = z.object({
  type: z.enum(["metaphor", "emotion", "scene", "action", "other"]).optional(),
  intensity: z.preprocess(
    (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
    z.number().int().min(1).max(5),
  ).optional(),
  emotionTags: stringListField.optional(),
  sceneTags: stringListField.optional(),
  usageConditions: textField(2_000).optional(),
  avoidConditions: textField(2_000).optional(),
  sourceMemo: textField(2_000).optional(),
  isFixed: z.boolean().optional(),
});

const rubyPresetFieldsSchema = z.object({
  rubyStyle: z.enum(["kanji", "katakana", "latin", "all"]).optional(),
  emphStyle: z.enum(["dot", "circle", "open", "none"]).optional(),
  dictionary: z
    .array(z.object({ surface: z.string().trim().min(1).max(100), ruby: z.string().trim().min(1).max(200) }))
    .max(1000)
    .optional(),
  emphWords: stringListField.optional(),
  maxRubyLength: z.preprocess(
    (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
    z.number().int().min(1).max(200),
  ).optional(),
  /** "work" ならこの作品専用、"global" なら全作品共通。create のときだけ使う */
  scope: z.enum(["work", "global"]).optional(),
});

const layoutFieldsSchema = z.object({
  direction: z.enum(["horizontal", "vertical"]).optional(),
  fontFamily: z.enum(["serif", "sans"]).optional(),
  fontSize: z.number().min(8).max(48).optional(),
  lineHeight: z.number().min(1).max(4).optional(),
  letterSpacing: z.number().min(0).max(1).optional(),
  padding: z.number().min(0).max(200).optional(),
  columns: z.union([z.literal(1), z.literal(2)]).optional(),
  charsPerLine: z.number().int().min(10).max(120).optional(),
  linesPerPage: z.number().int().min(5).max(100).optional(),
  pageView: z.boolean().optional(),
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
    /** 内部 ID(コンテキストの [id:...])。指定時は名前検索より優先し、同名の人物も区別できる */
    characterId: z.string().trim().min(1).max(64).optional(),
    newName: z.string().trim().min(1).max(100).optional(),
    fields: characterFieldsSchema.optional(),
    /** 空にしたい項目名 (kana / role / age / appearance / personality / background / aliases / notes / color) */
    clear: clearField,
  }),
  z.object({
    type: z.literal("term.create"),
    term: z.string().trim().min(1).max(200),
    fields: termFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("term.update"),
    term: z.string().trim().min(1).max(200),
    termId: z.string().trim().min(1).max(64).optional(),
    newTerm: z.string().trim().min(1).max(200).optional(),
    fields: termFieldsSchema.optional(),
    clear: clearField,
  }),
  z.object({
    type: z.literal("timeline.create"),
    title: z.string().trim().min(1).max(200),
    fields: timelineFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("timeline.update"),
    title: z.string().trim().min(1).max(200),
    timelineId: z.string().trim().min(1).max(64).optional(),
    newTitle: z.string().trim().min(1).max(200).optional(),
    fields: timelineFieldsSchema.optional(),
    clear: clearField,
  }),
  z.object({
    type: z.literal("setting_document.create"),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(200_000).optional(),
  }),
  z.object({
    type: z.literal("setting_document.update"),
    title: z.string().trim().min(1).max(200),
    documentId: z.string().trim().min(1).max(64).optional(),
    newTitle: z.string().trim().min(1).max(200).optional(),
    body: z.string().max(200_000).optional(),
  }),
  z.object({
    type: z.literal("character.delete"),
    name: z.string().trim().min(1).max(100),
    characterId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("term.delete"),
    term: z.string().trim().min(1).max(200),
    termId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("timeline.delete"),
    title: z.string().trim().min(1).max(200),
    timelineId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("setting_document.delete"),
    title: z.string().trim().min(1).max(200),
    documentId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("work.update"),
    fields: z
      .object({
        title: z.string().trim().min(1).max(200).optional(),
        author: textField(200).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal("work.create"),
    title: z.string().trim().min(1).max(200),
    author: textField(200).optional(),
  }),
  z.object({ type: z.literal("work.delete") }),
  z.object({
    type: z.literal("unit.create"),
    kind: z.enum(["volume", "chapter", "episode", "scene"]),
    title: z.string().trim().max(200).optional(),
    parentTitle: z.string().trim().min(1).max(200).optional(),
    /** 親の内部 ID(parentTitle より優先) */
    parentId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("unit.update"),
    title: z.string().trim().min(1).max(200),
    unitId: z.string().trim().min(1).max(64).optional(),
    newTitle: z.string().trim().min(1).max(200).optional(),
    /** null は「親を外してルートにする」。未指定は移動しない */
    parentTitle: z.string().trim().min(1).max(200).nullable().optional(),
    /** 移動先の親の内部 ID(parentTitle より優先)。null でルートへ */
    parentId: z.string().trim().min(1).max(64).nullable().optional(),
  }),
  z.object({
    type: z.literal("unit.delete"),
    title: z.string().trim().min(1).max(200),
    unitId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("doc.set"),
    unitTitle: z.string().trim().min(1).max(200),
    unitId: z.string().trim().min(1).max(64).optional(),
    text: z.string().max(200_000),
    mode: z.enum(["replace", "append"]).optional(),
  }),
  z.object({
    type: z.literal("doc.restore_revision"),
    unitTitle: z.string().trim().min(1).max(200),
    unitId: z.string().trim().min(1).max(64).optional(),
    revisionId: z.string().trim().min(1).max(100).optional(),
  }),
  z.object({
    type: z.literal("expression.create"),
    text: z.string().trim().min(1).max(500),
    fields: expressionFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("expression.update"),
    text: z.string().trim().min(1).max(500),
    expressionId: z.string().trim().min(1).max(64).optional(),
    newText: z.string().trim().min(1).max(500).optional(),
    fields: expressionFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("expression.delete"),
    text: z.string().trim().min(1).max(500),
    expressionId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("ruby_preset.create"),
    name: z.string().trim().min(1).max(100),
    fields: rubyPresetFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("ruby_preset.update"),
    name: z.string().trim().min(1).max(100),
    presetId: z.string().trim().min(1).max(64).optional(),
    newName: z.string().trim().min(1).max(100).optional(),
    fields: rubyPresetFieldsSchema.optional(),
  }),
  z.object({
    type: z.literal("ruby_preset.delete"),
    name: z.string().trim().min(1).max(100),
    presetId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("layout.update"),
    fields: layoutFieldsSchema,
  }),
  z.object({
    type: z.literal("image.delete"),
    kind: z.enum(["cover", "character"]).optional(),
    characterName: z.string().trim().min(1).max(100).optional(),
    characterId: z.string().trim().min(1).max(64).optional(),
    index: z.number().int().min(0).max(100).optional(),
  }),
  z.object({
    type: z.literal("backup.create"),
    label: z.string().trim().max(100).optional(),
  }),
  z.object({ type: z.literal("backup.list") }),
  z.object({
    type: z.literal("backup.restore"),
    backupId: z.string().trim().min(1).max(100).optional(),
  }),
  z.object({ type: z.literal("undo") }),
]);

export type ChatAction = z.infer<typeof chatActionSchema>;

/** 設定への反映結果。UI はこれをそのまま一覧表示する */
export interface ChatActionResult {
  type: ChatAction["type"] | "unknown";
  label: string;
  ok: boolean;
  detail?: string;
  /** この操作の前に作られた自動バックアップ。画面の「取り消す」ボタンが使う */
  backupId?: string;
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
  "character.delete": "character.delete",
  "character.remove": "character.delete",
  "term.delete": "term.delete",
  "term.remove": "term.delete",
  "worldterm.delete": "term.delete",
  "timeline.delete": "timeline.delete",
  "timeline.remove": "timeline.delete",
  "settingdocument.delete": "setting_document.delete",
  "setting_document.delete": "setting_document.delete",
  "document.delete": "setting_document.delete",
  "work.update": "work.update",
  "work.edit": "work.update",
  "work.create": "work.create",
  "work.add": "work.create",
  "work.new": "work.create",
  "work.delete": "work.delete",
  "work.remove": "work.delete",
  "unit.create": "unit.create",
  "unit.add": "unit.create",
  "unit.new": "unit.create",
  "episode.create": "unit.create",
  "chapter.create": "unit.create",
  "unit.update": "unit.update",
  "unit.edit": "unit.update",
  "unit.rename": "unit.update",
  "unit.move": "unit.update",
  "unit.delete": "unit.delete",
  "unit.remove": "unit.delete",
  "episode.delete": "unit.delete",
  "doc.set": "doc.set",
  "doc.update": "doc.set",
  "doc.write": "doc.set",
  "doc.replace": "doc.set",
  "doc.append": "doc.set",
  "doc.restore_revision": "doc.restore_revision",
  "doc.restore": "doc.restore_revision",
  "revision.restore": "doc.restore_revision",
  "expression.create": "expression.create",
  "expression.add": "expression.create",
  "expression.new": "expression.create",
  "expression.update": "expression.update",
  "expression.edit": "expression.update",
  "expression.delete": "expression.delete",
  "expression.remove": "expression.delete",
  "ruby_preset.create": "ruby_preset.create",
  "rubypreset.create": "ruby_preset.create",
  "preset.create": "ruby_preset.create",
  "ruby_preset.update": "ruby_preset.update",
  "rubypreset.update": "ruby_preset.update",
  "preset.update": "ruby_preset.update",
  "ruby_preset.delete": "ruby_preset.delete",
  "rubypreset.delete": "ruby_preset.delete",
  "preset.delete": "ruby_preset.delete",
  "layout.update": "layout.update",
  "layout.set": "layout.update",
  "image.delete": "image.delete",
  "image.remove": "image.delete",
  "backup.create": "backup.create",
  "backup.make": "backup.create",
  "backup.snapshot": "backup.create",
  "backup.list": "backup.list",
  "backup.restore": "backup.restore",
  "backup.undo": "undo",
  "undo": "undo",
  "人物削除": "character.delete",
  "用語削除": "term.delete",
  "年表削除": "timeline.delete",
  "設定資料削除": "setting_document.delete",
  "資料削除": "setting_document.delete",
  "作品更新": "work.update",
  "作品作成": "work.create",
  "作品追加": "work.create",
  "作品削除": "work.delete",
  "話追加": "unit.create",
  "話作成": "unit.create",
  "章追加": "unit.create",
  "話更新": "unit.update",
  "話削除": "unit.delete",
  "本文保存": "doc.set",
  "本文更新": "doc.set",
  "本文復元": "doc.restore_revision",
  "表現追加": "expression.create",
  "表現登録": "expression.create",
  "表現更新": "expression.update",
  "表現削除": "expression.delete",
  "プリセット追加": "ruby_preset.create",
  "プリセット作成": "ruby_preset.create",
  "プリセット更新": "ruby_preset.update",
  "プリセット削除": "ruby_preset.delete",
  "レイアウト更新": "layout.update",
  "組版更新": "layout.update",
  "画像削除": "image.delete",
  "バックアップ作成": "backup.create",
  "バックアップ一覧": "backup.list",
  "バックアップ復元": "backup.restore",
  "元に戻す": "undo",
  "取り消し": "undo",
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
  new_text: "newText",
  date_label: "dateLabel",
  source_name: "sourceName",
  unit_title: "unitTitle",
  parent_title: "parentTitle",
  character_name: "characterName",
  backup_id: "backupId",
  ruby_style: "rubyStyle",
  emph_style: "emphStyle",
  emph_words: "emphWords",
  max_ruby_length: "maxRubyLength",
  emotion_tags: "emotionTags",
  scene_tags: "sceneTags",
  usage_conditions: "usageConditions",
  avoid_conditions: "avoidConditions",
  source_memo: "sourceMemo",
  is_fixed: "isFixed",
  font_family: "fontFamily",
  font_size: "fontSize",
  line_height: "lineHeight",
  letter_spacing: "letterSpacing",
  chars_per_line: "charsPerLine",
  lines_per_page: "linesPerPage",
  page_view: "pageView",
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
  work: ["title", "author"],
  expression: [
    "type",
    "intensity",
    "emotionTags",
    "sceneTags",
    "usageConditions",
    "avoidConditions",
    "sourceMemo",
    "isFixed",
  ],
  ruby_preset: ["rubyStyle", "emphStyle", "dictionary", "emphWords", "maxRubyLength", "scope"],
  layout: [
    "direction",
    "fontFamily",
    "fontSize",
    "lineHeight",
    "letterSpacing",
    "padding",
    "columns",
    "charsPerLine",
    "linesPerPage",
    "pageView",
  ],
};

const TARGET_KEY: Record<string, string> = {
  character: "name",
  term: "term",
  timeline: "title",
  setting_document: "title",
  unit: "title",
  doc: "unitTitle",
  expression: "text",
  ruby_preset: "name",
};

const NEW_KEY: Record<string, string> = {
  character: "newName",
  term: "newTerm",
  timeline: "newTitle",
  setting_document: "newTitle",
  unit: "newTitle",
  expression: "newText",
  ruby_preset: "newName",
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

  if (entity === "doc" && item.unitTitle === undefined) {
    for (const alias of ["unit", "unitName", "title"]) {
      if (typeof item[alias] === "string") {
        item.unitTitle = item[alias];
        break;
      }
    }
  }

  if (type === "backup.restore" && item.backupId === undefined && typeof item.id === "string") {
    item.backupId = item.id;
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
    case "character.delete":
      return `人物「${action.name}」を削除`;
    case "term.delete":
      return `用語「${action.term}」を削除`;
    case "timeline.delete":
      return `年表「${action.title}」を削除`;
    case "setting_document.delete":
      return `設定資料「${action.title}」を削除`;
    case "work.update":
      return "作品情報を更新";
    case "work.create":
      return `作品「${action.title}」を作成`;
    case "work.delete":
      return "この作品を削除";
    case "unit.create":
      return `話「${action.title ?? ""}」を追加`;
    case "unit.update":
      return `話「${action.title}」を更新`;
    case "unit.delete":
      return `話「${action.title}」を削除`;
    case "doc.set":
      return action.mode === "append"
        ? `本文「${action.unitTitle}」へ追記`
        : `本文「${action.unitTitle}」を保存`;
    case "doc.restore_revision":
      return `本文「${action.unitTitle}」を履歴から復元`;
    case "expression.create":
      return `表現「${action.text.slice(0, 30)}」を追加`;
    case "expression.update":
      return `表現「${action.text.slice(0, 30)}」を更新`;
    case "expression.delete":
      return `表現「${action.text.slice(0, 30)}」を削除`;
    case "ruby_preset.create":
      return `ルビプリセット「${action.name}」を追加`;
    case "ruby_preset.update":
      return `ルビプリセット「${action.name}」を更新`;
    case "ruby_preset.delete":
      return `ルビプリセット「${action.name}」を削除`;
    case "layout.update":
      return "レイアウト(組版)を更新";
    case "image.delete":
      return "画像を削除";
    case "backup.create":
      return "バックアップを作成";
    case "backup.list":
      return "バックアップ一覧";
    case "backup.restore":
      return "バックアップから復元";
    case "undo":
      return "直前の状態に戻す";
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

/** 指定した項目を空値に戻す (clear 指定の適用) */
function applyClear<T extends Record<string, unknown>>(
  base: T,
  clear: readonly string[] | undefined,
  emptyValues: Record<string, unknown>,
): T {
  if (!clear || clear.length === 0) return base;
  const next: Record<string, unknown> = { ...base };
  for (const key of clear) {
    if (key in emptyValues) next[key] = emptyValues[key];
  }
  return next as T;
}

const EXPRESSION_FIELD_LABELS: Record<string, string> = {
  type: "種類",
  intensity: "強さ",
  emotionTags: "感情タグ",
  sceneTags: "場面タグ",
  usageConditions: "使用条件",
  avoidConditions: "回避条件",
  sourceMemo: "出典メモ",
  isFixed: "固定",
};

const LAYOUT_FIELD_LABELS: Record<string, string> = {
  direction: "向き",
  fontFamily: "フォント",
  fontSize: "文字サイズ",
  lineHeight: "行間",
  letterSpacing: "字間",
  padding: "余白",
  columns: "段組",
  charsPerLine: "1行の文字数",
  linesPerPage: "1ページの行数",
  pageView: "ページビュー",
};

interface StoreCache {
  characters?: CharacterRow[];
  terms?: WorldTermRow[];
  timeline?: TimelinePointRow[];
  documents?: SettingDocumentRow[];
  units?: UnitRow[];
  expressions?: ExpressionRow[];
  presets?: RubyPreset[];
  images?: WorkImageRow[];
}

function matchesCharacter(row: CharacterRow, key: string): boolean {
  return [row.name, row.kana, ...row.aliases].some((value) => value !== "" && normalizeKey(value) === key);
}

/**
 * 更新・削除の対象を特定する。内部 ID が指定されていれば ID で一意に引き、
 * 同名の項目が複数あっても区別できる。ID が無ければ従来どおり名前で照合する
 * (0 件・複数件はエラー)。ID は作品コンテキストの [id:...] から AI が渡す。
 */
function resolveTarget<T extends { id: string }>(
  rows: T[],
  id: string | undefined,
  matches: (row: T) => boolean,
  messages: { byIdNotFound: string; byNameNotFound: string; ambiguous: string },
): T {
  if (id) {
    const byId = rows.find((row) => row.id === id);
    if (!byId) throw new Error(messages.byIdNotFound);
    return byId;
  }
  const found = rows.filter(matches);
  if (found.length === 0) throw new Error(messages.byNameNotFound);
  if (found.length > 1) throw new Error(messages.ambiguous);
  return found[0]!;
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

async function loadUnits(cache: StoreCache, userId: string, workId: string): Promise<UnitRow[]> {
  cache.units ??= await listUnits(userId, workId);
  return cache.units;
}

async function loadExpressions(cache: StoreCache, userId: string, workId: string): Promise<ExpressionRow[]> {
  cache.expressions ??= await listExpressions(userId, workId);
  return cache.expressions;
}

async function loadPresets(cache: StoreCache, userId: string, workId: string): Promise<RubyPreset[]> {
  cache.presets ??= await listRubyPresets(userId, workId);
  return cache.presets;
}

async function loadImages(cache: StoreCache, userId: string, workId: string): Promise<WorkImageRow[]> {
  cache.images ??= await listImagesForWork(userId, workId);
  return cache.images;
}

/** 話を 1 件に特定する。内部 ID があれば ID で引き、同名の話も区別できる。無ければタイトル照合(同名が複数ある場合はエラー) */
async function resolveUnit(
  cache: StoreCache,
  userId: string,
  workId: string,
  title: string,
  id?: string,
): Promise<UnitRow> {
  const units = await loadUnits(cache, userId, workId);
  if (id) {
    const byId = units.find((row) => row.id === id);
    if (!byId) throw new Error(`指定された ID の話が見つかりません`);
    return byId;
  }
  const key = normalizeKey(title);
  const matches = units.filter((row) => normalizeKey(row.title) === key);
  if (matches.length === 0) throw new Error(`話「${title}」が見つかりません`);
  if (matches.length > 1) throw new Error(`話「${title}」に一致する項目が複数あります`);
  return matches[0]!;
}

/** image.delete の対象を特定する(一覧は新しい順) */
async function resolveImageTarget(
  cache: StoreCache,
  userId: string,
  workId: string,
  action: Extract<ChatAction, { type: "image.delete" }>,
): Promise<WorkImageRow> {
  let images = await loadImages(cache, userId, workId);
  if (action.kind) images = images.filter((row) => row.kind === action.kind);
  if (action.characterId) {
    images = images.filter((row) => row.characterId === action.characterId);
  } else if (action.characterName) {
    const characters = await loadCharacters(cache, userId, workId);
    const key = normalizeKey(action.characterName);
    const character = characters.find((row) => matchesCharacter(row, key));
    if (!character) throw new Error(`人物「${action.characterName}」が見つかりません`);
    images = images.filter((row) => row.characterId === character.id);
  }
  const target = images[action.index ?? 0];
  if (!target) throw new Error("削除できる画像が見つかりません");
  return target;
}

function formatBackupLine(backup: AiBackupRow): string {
  const when = backup.createdAt.slice(0, 16).replace("T", " ");
  return `${when} ${backup.label} (id: ${backup.id})`;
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
      const current = resolveTarget(
        characters,
        action.characterId,
        (row) => matchesCharacter(row, normalizeKey(action.name)),
        {
          byIdNotFound: `指定された ID の人物が見つかりません`,
          byNameNotFound: `人物「${action.name}」が見つかりません`,
          ambiguous: `人物「${action.name}」に一致する項目が複数あります`,
        },
      );
      const key = normalizeKey(current.name);
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newName === undefined && !(action.clear && action.clear.length > 0)) {
        throw new Error(`人物「${action.name}」の変更内容がありません`);
      }
      const nextName = action.newName ?? current.name;
      if (normalizeKey(nextName) !== key && characters.some((row) => row.id !== current.id && matchesCharacter(row, normalizeKey(nextName)))) {
        throw new Error(`人物「${nextName}」は既に登録されています`);
      }
      const mergedCharacter = applyClear(
        {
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
        },
        action.clear,
        { kana: "", color: null, role: "", age: "", appearance: "", personality: "", background: "", aliases: [], notes: "" },
      );
      const input = characterInputSchema.safeParse(mergedCharacter);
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
      const current = resolveTarget(
        terms,
        action.termId,
        (row) => normalizeKey(row.term) === normalizeKey(action.term),
        {
          byIdNotFound: `指定された ID の用語が見つかりません`,
          byNameNotFound: `用語「${action.term}」が見つかりません`,
          ambiguous: `用語「${action.term}」に一致する項目が複数あります`,
        },
      );
      const key = normalizeKey(current.term);
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newTerm === undefined && !(action.clear && action.clear.length > 0)) {
        throw new Error(`用語「${action.term}」の変更内容がありません`);
      }
      const nextTerm = action.newTerm ?? current.term;
      if (
        normalizeKey(nextTerm) !== key &&
        terms.some((row) => row.id !== current.id && normalizeKey(row.term) === normalizeKey(nextTerm))
      ) {
        throw new Error(`用語「${nextTerm}」は既に登録されています`);
      }
      const input = worldTermInputSchema.safeParse(
        applyClear(
          {
            term: nextTerm,
            reading: changed.reading ?? current.reading,
            category: changed.category ?? current.category,
            description: changed.description ?? current.description,
            notes: changed.notes ?? current.notes,
          },
          action.clear,
          { reading: "", category: "", description: "", notes: "" },
        ),
      );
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
      const current = resolveTarget(
        points,
        action.timelineId,
        (row) => normalizeKey(row.title) === normalizeKey(action.title),
        {
          byIdNotFound: `指定された ID の年表が見つかりません`,
          byNameNotFound: `年表「${action.title}」が見つかりません`,
          ambiguous: `年表「${action.title}」に一致する項目が複数あります`,
        },
      );
      const key = normalizeKey(current.title);
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newTitle === undefined && !(action.clear && action.clear.length > 0)) {
        throw new Error(`年表「${action.title}」の変更内容がありません`);
      }
      const nextTitle = action.newTitle ?? current.title;
      if (
        normalizeKey(nextTitle) !== key &&
        points.some((row) => row.id !== current.id && normalizeKey(row.title) === normalizeKey(nextTitle))
      ) {
        throw new Error(`年表「${nextTitle}」は既に登録されています`);
      }
      const input = timelinePointInputSchema.safeParse(
        applyClear(
          {
            title: nextTitle,
            dateLabel: changed.dateLabel ?? current.dateLabel,
            description: changed.description ?? current.description,
          },
          action.clear,
          { dateLabel: "", description: "" },
        ),
      );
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
      const current = resolveTarget(
        documents,
        action.documentId,
        (row) => normalizeKey(row.title) === normalizeKey(action.title),
        {
          byIdNotFound: `指定された ID の設定資料が見つかりません`,
          byNameNotFound: `設定資料「${action.title}」が見つかりません`,
          ambiguous: `設定資料「${action.title}」が複数あります`,
        },
      );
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
    case "character.delete": {
      const characters = await loadCharacters(cache, userId, workId);
      const current = resolveTarget(
        characters,
        action.characterId,
        (row) => matchesCharacter(row, normalizeKey(action.name)),
        {
          byIdNotFound: `指定された ID の人物が見つかりません`,
          byNameNotFound: `人物「${action.name}」が見つかりません`,
          ambiguous: `人物「${action.name}」に一致する項目が複数あります`,
        },
      );
      await deleteCharacter(userId, current.id);
      cache.characters = (cache.characters ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "term.delete": {
      const terms = await loadTerms(cache, userId, workId);
      const current = resolveTarget(
        terms,
        action.termId,
        (row) => normalizeKey(row.term) === normalizeKey(action.term),
        {
          byIdNotFound: `指定された ID の用語が見つかりません`,
          byNameNotFound: `用語「${action.term}」が見つかりません`,
          ambiguous: `用語「${action.term}」に一致する項目が複数あります`,
        },
      );
      await deleteTerm(userId, current.id);
      cache.terms = (cache.terms ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "timeline.delete": {
      const points = await loadTimeline(cache, userId, workId);
      const current = resolveTarget(
        points,
        action.timelineId,
        (row) => normalizeKey(row.title) === normalizeKey(action.title),
        {
          byIdNotFound: `指定された ID の年表が見つかりません`,
          byNameNotFound: `年表「${action.title}」が見つかりません`,
          ambiguous: `年表「${action.title}」に一致する項目が複数あります`,
        },
      );
      await deleteTimelinePoint(userId, current.id);
      cache.timeline = (cache.timeline ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "setting_document.delete": {
      const documents = await loadDocuments(cache, userId, workId);
      const current = resolveTarget(
        documents,
        action.documentId,
        (row) => normalizeKey(row.title) === normalizeKey(action.title),
        {
          byIdNotFound: `指定された ID の設定資料が見つかりません`,
          byNameNotFound: `設定資料「${action.title}」が見つかりません`,
          ambiguous: `設定資料「${action.title}」が複数あります`,
        },
      );
      await deleteSettingDocument(userId, current.id);
      cache.documents = (cache.documents ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "work.update": {
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0) throw new Error("作品情報の変更内容がありません");
      const before = await getWork(userId, workId);
      if (!before) throw new Error("作品が見つかりません");
      const updated = await updateWork(userId, workId, {
        title: typeof changed.title === "string" ? changed.title : undefined,
        author: typeof changed.author === "string" ? changed.author : undefined,
      });
      const parts: string[] = [];
      if (changed.title) parts.push(`タイトル: ${before.title} → ${updated.title}`);
      if (changed.author !== undefined) parts.push(`著者: ${before.author || "(なし)"} → ${updated.author || "(なし)"}`);
      return parts.join(" / ") || undefined;
    }
    case "work.create": {
      const plan = await getEffectivePlan(userId);
      const limit = planLimits(plan).works;
      if (limit !== null && (await countWorks(userId)) >= limit) {
        throw new Error(`${PLANS[plan].name} プランは作品 ${limit} 件までです`);
      }
      const created = await createWork(userId, { title: action.title, author: action.author ?? "" });
      return `新しい作品を作成しました (id: ${created.id})`;
    }
    case "work.delete": {
      await deleteWork(userId, workId);
      return "作品を削除しました。自動バックアップから新しい作品として復元できます";
    }
    case "unit.create": {
      let parentId: string | null = null;
      if (action.parentId || action.parentTitle) {
        const parent = await resolveUnit(cache, userId, workId, action.parentTitle ?? "", action.parentId);
        parentId = parent.id;
      }
      const created = await createUnit(userId, workId, {
        kind: action.kind,
        title: action.title ?? "",
        parentId,
      });
      cache.units = [...(cache.units ?? []), created];
      return `${action.kind}${action.parentTitle ? ` / 親: ${action.parentTitle}` : ""}`;
    }
    case "unit.update": {
      const current = await resolveUnit(cache, userId, workId, action.title, action.unitId);
      const parts: string[] = [];
      if (action.newTitle && action.newTitle !== current.title) {
        await updateUnitTitle(userId, current.id, action.newTitle);
        parts.push(`タイトル: ${current.title} → ${action.newTitle}`);
      }
      if (action.parentId !== undefined || action.parentTitle !== undefined) {
        const parent =
          action.parentId !== undefined
            ? action.parentId === null
              ? null
              : await resolveUnit(cache, userId, workId, "", action.parentId)
            : action.parentTitle === null
              ? null
              : await resolveUnit(cache, userId, workId, action.parentTitle!);
        await moveUnit(userId, current.id, parent?.id ?? null);
        parts.push(parent ? `親を「${parent.title}」へ移動` : "親を外してルートへ移動");
      }
      if (parts.length === 0) throw new Error(`話「${action.title}」の変更内容がありません`);
      cache.units = undefined;
      return parts.join(" / ");
    }
    case "unit.delete": {
      const current = await resolveUnit(cache, userId, workId, action.title, action.unitId);
      await deleteUnit(userId, current.id);
      cache.units = (cache.units ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "doc.set": {
      const unit = await resolveUnit(cache, userId, workId, action.unitTitle, action.unitId);
      const mode = action.mode ?? "replace";
      let docJson: string;
      if (mode === "append") {
        const existing = await getDoc(userId, unit.id);
        docJson = existing ? appendTextToDocJson(existing.docJson, action.text) : plainTextToDocJson(action.text);
      } else {
        docJson = plainTextToDocJson(action.text);
      }
      const saved = await saveDoc(userId, unit.id, docJson, "ai_adopt");
      return `${saved.charCount.toLocaleString()}文字${mode === "append" ? " (追記)" : " (置き換え・履歴にも保存)"}`;
    }
    case "doc.restore_revision": {
      const unit = await resolveUnit(cache, userId, workId, action.unitTitle, action.unitId);
      const revisions = await listRevisions(userId, unit.id);
      const target = action.revisionId
        ? revisions.find((row) => row.id === action.revisionId)
        : revisions[0];
      if (!target) throw new Error("復元できる履歴がありません");
      const restored = await restoreRevision(userId, unit.id, target.id);
      return `${target.createdAt.slice(0, 16).replace("T", " ")} の履歴に戻しました (${restored.charCount.toLocaleString()}文字)`;
    }
    case "expression.create": {
      const expressions = await loadExpressions(cache, userId, workId);
      const key = normalizeKey(action.text);
      if (expressions.some((row) => normalizeKey(row.text) === key)) {
        throw new Error("同じ表現が既に登録されています");
      }
      const fields = compactFields(action.fields ?? {});
      const input = expressionInputSchema.safeParse({
        text: action.text,
        type: fields.type ?? "other",
        intensity: fields.intensity,
        emotionTags: fields.emotionTags,
        sceneTags: fields.sceneTags,
        usageConditions: fields.usageConditions,
        avoidConditions: fields.avoidConditions,
        sourceMemo: fields.sourceMemo,
        isFixed: fields.isFixed,
      });
      if (!input.success) throw new Error("表現の内容が不正です(文字数などを確認してください)");
      const created = await createExpression(userId, workId, input.data);
      cache.expressions = [created, ...(cache.expressions ?? [])];
      return describeChanges({}, fields, EXPRESSION_FIELD_LABELS) || undefined;
    }
    case "expression.update": {
      const expressions = await loadExpressions(cache, userId, workId);
      const current = resolveTarget(
        expressions,
        action.expressionId,
        (row) => normalizeKey(row.text) === normalizeKey(action.text),
        {
          byIdNotFound: `指定された ID の表現が見つかりません`,
          byNameNotFound: `表現が見つかりません`,
          ambiguous: `一致する表現が複数あります`,
        },
      );
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0 && action.newText === undefined) {
        throw new Error("表現の変更内容がありません");
      }
      const input = expressionInputSchema.safeParse({
        text: action.newText ?? current.text,
        type: changed.type ?? current.type,
        intensity: changed.intensity ?? current.intensity,
        emotionTags: changed.emotionTags ?? current.emotionTags,
        sceneTags: changed.sceneTags ?? current.sceneTags,
        usageConditions: changed.usageConditions ?? current.usageConditions,
        avoidConditions: changed.avoidConditions ?? current.avoidConditions,
        sourceMemo: changed.sourceMemo ?? current.sourceMemo,
        isFixed: changed.isFixed ?? current.isFixed,
      });
      if (!input.success) throw new Error("表現の内容が不正です(文字数などを確認してください)");
      const updated = await updateExpression(userId, current.id, input.data);
      cache.expressions = (cache.expressions ?? []).map((row) => (row.id === updated.id ? updated : row));
      return describeChanges({ ...current }, changed, EXPRESSION_FIELD_LABELS) || undefined;
    }
    case "expression.delete": {
      const expressions = await loadExpressions(cache, userId, workId);
      const current = resolveTarget(
        expressions,
        action.expressionId,
        (row) => normalizeKey(row.text) === normalizeKey(action.text),
        {
          byIdNotFound: `指定された ID の表現が見つかりません`,
          byNameNotFound: `表現が見つかりません`,
          ambiguous: `一致する表現が複数あります`,
        },
      );
      await deleteExpression(userId, current.id);
      cache.expressions = (cache.expressions ?? []).filter((row) => row.id !== current.id);
      return "自動バックアップから復元できます";
    }
    case "ruby_preset.create": {
      const presets = await loadPresets(cache, userId, workId);
      const key = normalizeKey(action.name);
      if (presets.some((row) => normalizeKey(row.name) === key)) {
        throw new Error(`プリセット「${action.name}」は既にあります`);
      }
      const fields = compactFields(action.fields ?? {});
      const created = await createRubyPreset(userId, {
        name: action.name,
        workId: fields.scope === "global" ? null : workId,
        rubyStyle: (fields.rubyStyle as RubyPreset["rubyStyle"]) ?? "kanji",
        emphStyle: (fields.emphStyle as RubyPreset["emphStyle"]) ?? "dot",
        rules: {
          ...(fields.dictionary ? { dictionary: fields.dictionary as RubyPreset["rules"]["dictionary"] } : {}),
          ...(fields.emphWords ? { emphWords: fields.emphWords as string[] } : {}),
          ...(fields.maxRubyLength ? { maxRubyLength: fields.maxRubyLength as number } : {}),
        },
      });
      cache.presets = [...(cache.presets ?? []), created];
      return fields.scope === "global" ? "全作品共通" : "この作品専用";
    }
    case "ruby_preset.update": {
      const presets = await loadPresets(cache, userId, workId);
      const current = resolveTarget(
        presets,
        action.presetId,
        (row) => normalizeKey(row.name) === normalizeKey(action.name),
        {
          byIdNotFound: `指定された ID のプリセットが見つかりません`,
          byNameNotFound: `プリセット「${action.name}」が見つかりません`,
          ambiguous: `プリセット「${action.name}」が複数あります`,
        },
      );
      const changed = compactFields(action.fields ?? {});
      const rules: Partial<RubyPreset["rules"]> = {};
      if (changed.dictionary) rules.dictionary = changed.dictionary as RubyPreset["rules"]["dictionary"];
      if (changed.emphWords) rules.emphWords = changed.emphWords as string[];
      if (changed.maxRubyLength) rules.maxRubyLength = changed.maxRubyLength as number;
      if (
        Object.keys(changed).length === 0 &&
        action.newName === undefined
      ) {
        throw new Error(`プリセット「${action.name}」の変更内容がありません`);
      }
      const updated = await updateRubyPreset(userId, current.id, {
        ...(action.newName ? { name: action.newName } : {}),
        ...(changed.rubyStyle ? { rubyStyle: changed.rubyStyle as RubyPreset["rubyStyle"] } : {}),
        ...(changed.emphStyle ? { emphStyle: changed.emphStyle as RubyPreset["emphStyle"] } : {}),
        ...(Object.keys(rules).length > 0 ? { rules } : {}),
      });
      cache.presets = (cache.presets ?? []).map((row) => (row.id === updated.id ? updated : row));
      return undefined;
    }
    case "ruby_preset.delete": {
      const presets = await loadPresets(cache, userId, workId);
      const current = resolveTarget(
        presets,
        action.presetId,
        (row) => normalizeKey(row.name) === normalizeKey(action.name),
        {
          byIdNotFound: `指定された ID のプリセットが見つかりません`,
          byNameNotFound: `プリセット「${action.name}」が見つかりません`,
          ambiguous: `プリセット「${action.name}」が複数あります`,
        },
      );
      await deleteRubyPreset(userId, current.id);
      cache.presets = (cache.presets ?? []).filter((row) => row.id !== current.id);
      return "プリセットは作品バックアップの対象外のため、自動バックアップには含まれません";
    }
    case "layout.update": {
      const current = await getWorkLayout(userId, workId);
      const changed = compactFields(action.fields ?? {});
      if (Object.keys(changed).length === 0) throw new Error("レイアウトの変更内容がありません");
      const saved: WorkLayout = await saveWorkLayout(
        userId,
        workId,
        normalizeLayout({ ...current, ...changed }),
      );
      return describeChanges(
        { ...current } as Record<string, unknown>,
        changed,
        LAYOUT_FIELD_LABELS,
      ) || `${saved.direction === "vertical" ? "縦書き" : "横書き"} / ${saved.fontSize}px`;
    }
    case "image.delete": {
      const target = await resolveImageTarget(cache, userId, workId, action);
      await deleteWorkImage(userId, target.id);
      cache.images = (cache.images ?? []).filter((row) => row.id !== target.id);
      return `${target.kind === "cover" ? "表紙" : "人物"}画像 (${target.createdAt.slice(0, 10)}) を削除。退避コピーから復元できます`;
    }
    case "backup.create": {
      const created = await createAiBackup(userId, workId, {
        label: action.label ?? "AIチャットから作成",
        reason: "manual",
      });
      return `${created.createdAt.slice(0, 16).replace("T", " ")} 時点の状態を保存しました (id: ${created.id})`;
    }
    case "backup.list": {
      const rows = await listAiBackups(userId, workId);
      if (rows.length === 0) return "バックアップはまだありません";
      return rows.slice(0, 10).map(formatBackupLine).join(" / ");
    }
    case "backup.restore": {
      const rows = await listAiBackups(userId);
      const target = action.backupId
        ? rows.find((row) => row.id === action.backupId || row.id.startsWith(action.backupId!))
        : rows.find((row) => row.workId === workId);
      if (!target) throw new Error("復元するバックアップが見つかりません");
      const result = await restoreAiBackup(userId, target.id);
      if (result.imported === 0) {
        throw new Error(`復元できませんでした${result.failed[0] ? `: ${result.failed[0]}` : ""}`);
      }
      return `${target.createdAt.slice(0, 16).replace("T", " ")} の状態に戻しました${result.restoredImages > 0 ? ` (画像 ${result.restoredImages} 件も復元)` : ""}。復元前の状態も自動保存済みです`;
    }
    case "undo": {
      const rows = await listAiBackups(userId, workId);
      const latest = rows[0];
      if (!latest) throw new Error("戻せるバックアップがありません");
      const result = await restoreAiBackup(userId, latest.id);
      if (result.imported === 0) {
        throw new Error(`復元できませんでした${result.failed[0] ? `: ${result.failed[0]}` : ""}`);
      }
      return `${latest.label} (${latest.createdAt.slice(0, 16).replace("T", " ")}) の状態に戻しました`;
    }
  }
}

const DESTRUCTIVE_TYPES: ReadonlySet<ChatAction["type"]> = new Set([
  "character.delete",
  "term.delete",
  "timeline.delete",
  "setting_document.delete",
  "expression.delete",
  "ruby_preset.delete",
  "unit.delete",
  "image.delete",
  "work.delete",
  "doc.restore_revision",
]);

/**
 * 元に戻しにくい操作かどうか。
 * これらを含む応答では、実行前に作品全体の自動バックアップを必ず取る。
 * backup.restore / undo は復元処理自体が復元前バックアップを取るため対象外。
 */
export function isDestructiveAction(action: ChatAction): boolean {
  if (DESTRUCTIVE_TYPES.has(action.type)) return true;
  if (action.type === "doc.set") return action.mode !== "append";
  if (action.type === "setting_document.update") return action.body !== undefined;
  return false;
}

/**
 * AI が返した操作を実際に保存する。
 * 作品の所有権は各ストアの関数で確認される。
 *
 * 破壊的な操作が含まれる場合は、先に自動バックアップを取る。
 * バックアップに失敗したら破壊的な操作だけを中止し、他は続行する
 * (バックアップなしで削除だけが実行される状態を作らない)。
 */
export async function applyChatActions(
  userId: string,
  workId: string,
  actions: readonly ChatAction[],
): Promise<ChatActionResult[]> {
  const cache: StoreCache = {};
  const results: ChatActionResult[] = [];
  const limited = actions.slice(0, MAX_CHAT_ACTIONS);
  const destructive = limited.filter(isDestructiveAction);

  let backupId: string | undefined;
  let backupFailed = false;
  if (destructive.length > 0) {
    try {
      const archiveImageIds: string[] = [];
      for (const action of destructive) {
        if (action.type === "image.delete") {
          const target = await resolveImageTarget(cache, userId, workId, action).catch(() => null);
          if (target) archiveImageIds.push(target.id);
        }
      }
      const backup = await createAiBackup(userId, workId, {
        label: `AI操作の前に自動保存: ${destructive.map((action) => actionLabel(action)).join("、")}`,
        reason: "auto",
        archiveImageIds,
      });
      backupId = backup.id;
      results.push({
        type: "backup.create",
        label: "自動バックアップを作成",
        ok: true,
        detail: "変更前の状態を保存しました。「元に戻して」で復元できます",
        backupId,
      });
    } catch {
      backupFailed = true;
    }
  }

  for (const action of limited) {
    const label = actionLabel(action);
    if (backupFailed && isDestructiveAction(action)) {
      results.push({
        type: action.type,
        label,
        ok: false,
        detail: "バックアップに失敗したため、この操作は中止しました",
      });
      continue;
    }
    try {
      const detail = await runAction(cache, userId, workId, action);
      results.push({
        type: action.type,
        label,
        ok: true,
        detail,
        ...(backupId && isDestructiveAction(action) ? { backupId } : {}),
      });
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
