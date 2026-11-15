/**
 * ルビ/圏点プリセットのサーバー側 CRUD。
 *
 * 既存の store（src/lib/world/store.ts, src/lib/characters/store.ts）の流儀に合わせて、
 * 所有者チェックは「作品＋ユーザー」で行い、失敗時は日本語メッセージの Error を投げる。
 */
import { and, asc, desc, eq } from "drizzle-orm";
import { listCharactersForWork } from "@/lib/characters/store";
import { getDb, type AppDb } from "@/lib/db";
import { rubyPresets, works } from "@/lib/db/schema";
import { listTermsForWork } from "@/lib/world/store";
import {
  DEFAULT_PRESET_TEMPLATES,
  normalizeRubyRules,
  parseRubyRules,
  serializeRubyRules,
  type RubyPreset,
  type RubyPresetInput,
  type RubyRuleEntry,
} from "./types";

type RubyPresetRow = typeof rubyPresets.$inferSelect;

function toPreset(row: RubyPresetRow): RubyPreset {
  return {
    id: row.id,
    workId: row.workId ?? null,
    name: row.name,
    rubyStyle: row.rubyStyle,
    emphStyle: row.emphStyle,
    rules: parseRubyRules(row.rulesJson),
  };
}

async function assertWorkOwned(db: AppDb, userId: string, workId: string): Promise<void> {
  const row = (
    await db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.id, workId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("作品が見つかりません");
}

/** 既定プリセットのシード。同時リクエストで二重挿入しないようプロセス内で直列化する */
const seedingInFlight = new Map<string, Promise<void>>();

async function seedDefaultPresets(userId: string): Promise<void> {
  const db = await getDb();
  const existing = (
    await db
      .select({ id: rubyPresets.id })
      .from(rubyPresets)
      .where(eq(rubyPresets.userId, userId))
      .limit(1)
  )[0];
  if (existing) return;

  const now = new Date();
  await db.insert(rubyPresets).values(
    DEFAULT_PRESET_TEMPLATES.map((template) => ({
      id: crypto.randomUUID(),
      userId,
      workId: null,
      name: template.name,
      rubyStyle: template.rubyStyle,
      emphStyle: template.emphStyle,
      rulesJson: serializeRubyRules(template.rules),
      isDefault: template.isDefault ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    })),
  );
}

/**
 * そのユーザーにプリセットが1件も無ければ初期プリセット（標準・なろう向け・
 * カクヨム向け・英語カタカナルビ）を作る。GET 時に1回だけ走る遅延シード。
 */
export function ensureDefaultPresets(userId: string): Promise<void> {
  const running = seedingInFlight.get(userId);
  if (running) return running;

  const started = seedDefaultPresets(userId).finally(() => {
    seedingInFlight.delete(userId);
  });
  seedingInFlight.set(userId, started);
  return started;
}

/**
 * プリセット一覧。workId を渡すと「全作品共通（workId=null）＋その作品専用」を返す。
 */
export async function listRubyPresets(
  userId: string,
  workId?: string | null,
): Promise<RubyPreset[]> {
  const db = await getDb();
  if (workId) await assertWorkOwned(db, userId, workId);

  const rows = await db
    .select()
    .from(rubyPresets)
    .where(eq(rubyPresets.userId, userId))
    .orderBy(desc(rubyPresets.isDefault), asc(rubyPresets.name));

  const visible = workId
    ? rows.filter((row) => row.workId === null || row.workId === workId)
    : rows;
  return visible.map(toPreset);
}

/** プリセット1件。所有者でなければ null */
export async function getRubyPreset(
  userId: string,
  presetId: string,
): Promise<RubyPreset | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(rubyPresets)
      .where(and(eq(rubyPresets.id, presetId), eq(rubyPresets.userId, userId)))
      .limit(1)
  )[0];
  return row ? toPreset(row) : null;
}

export async function createRubyPreset(
  userId: string,
  input: RubyPresetInput,
): Promise<RubyPreset> {
  const db = await getDb();
  const workId = input.workId ?? null;
  if (workId) await assertWorkOwned(db, userId, workId);

  const rules = normalizeRubyRules(input.rules);
  const [row] = await db
    .insert(rubyPresets)
    .values({
      id: crypto.randomUUID(),
      userId,
      workId,
      name: input.name.trim(),
      rubyStyle: input.rubyStyle,
      emphStyle: input.emphStyle,
      rulesJson: serializeRubyRules(rules),
      isDefault: 0,
    })
    .returning();
  return toPreset(row);
}

export async function updateRubyPreset(
  userId: string,
  presetId: string,
  input: Partial<RubyPresetInput>,
): Promise<RubyPreset> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: rubyPresets.id, rulesJson: rubyPresets.rulesJson })
      .from(rubyPresets)
      .where(and(eq(rubyPresets.id, presetId), eq(rubyPresets.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("プリセットが見つかりません");

  const patch: Partial<typeof rubyPresets.$inferInsert> = { updatedAt: new Date() };
  if (typeof input.name === "string") patch.name = input.name.trim();
  if (input.rubyStyle) patch.rubyStyle = input.rubyStyle;
  if (input.emphStyle) patch.emphStyle = input.emphStyle;
  if (input.workId !== undefined) {
    const nextWorkId = input.workId ?? null;
    if (nextWorkId) await assertWorkOwned(db, userId, nextWorkId);
    patch.workId = nextWorkId;
  }
  if (input.rules !== undefined) {
    const current = parseRubyRules(owned.rulesJson);
    patch.rulesJson = serializeRubyRules({ ...current, ...input.rules });
  }

  const [row] = await db
    .update(rubyPresets)
    .set(patch)
    .where(eq(rubyPresets.id, presetId))
    .returning();
  return toPreset(row);
}

export async function deleteRubyPreset(userId: string, presetId: string): Promise<void> {
  const db = await getDb();
  const owned = (
    await db
      .select({ id: rubyPresets.id })
      .from(rubyPresets)
      .where(and(eq(rubyPresets.id, presetId), eq(rubyPresets.userId, userId)))
      .limit(1)
  )[0];
  if (!owned) throw new Error("プリセットが見つかりません");
  await db.delete(rubyPresets).where(eq(rubyPresets.id, presetId));
}

/**
 * 作品に登録済みの固有名詞を辞書として集める。
 * - 世界観用語（world_terms）: term → reading
 * - 人物（characters）: name → kana
 * 読みが未入力のものは対象外。選択範囲への自動付与で extraTerms として渡す。
 */
export async function collectWorkTerms(
  workId: string,
  userId: string,
): Promise<RubyRuleEntry[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);

  const [terms, characters] = await Promise.all([
    listTermsForWork(workId),
    listCharactersForWork(workId),
  ]);

  const entries: RubyRuleEntry[] = [];
  const seen = new Set<string>();
  const push = (surface: string, ruby: string): void => {
    const s = surface.trim();
    const r = ruby.trim();
    if (s === "" || r === "" || s === r || seen.has(s)) return;
    seen.add(s);
    entries.push({ surface: s, ruby: r });
  };

  for (const term of terms) push(term.term, term.reading);
  for (const character of characters) push(character.name, character.kana);
  return entries;
}
