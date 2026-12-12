import { and, asc, eq } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { characters, works } from "@/lib/db/schema";
import type { CharacterInput, CharacterRow } from "./types";
import {
  collectImageKeysForCharacter,
  deleteImagesBestEffort,
} from "@/lib/images/cleanup";

export type { CharacterInput, CharacterRow } from "./types";

function parseAliases(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function toRow(row: typeof characters.$inferSelect): CharacterRow {
  return {
    id: row.id,
    workId: row.workId,
    name: row.name,
    kana: row.kana,
    aliases: parseAliases(row.aliases),
    color: row.color,
    role: row.role,
    age: row.age,
    appearance: row.appearance,
    personality: row.personality,
    background: row.background,
    notes: row.notes,
    isActive: row.isActive === 1,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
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

async function assertCharacterOwned(db: AppDb, userId: string, characterId: string): Promise<void> {
  const row = (
    await db
      .select({ id: characters.id })
      .from(characters)
      .innerJoin(works, eq(characters.workId, works.id))
      .where(and(eq(characters.id, characterId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  if (!row) throw new Error("人物が見つかりません");
}

export async function listCharacters(userId: string, workId: string): Promise<CharacterRow[]> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  return listCharactersForWork(workId);
}

/** 所有者確認済みの workId 用。呼び出し側で所有権を確認すること */
export async function listCharactersForWork(workId: string): Promise<CharacterRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(characters)
    .where(eq(characters.workId, workId))
    .orderBy(asc(characters.name));
  return rows.map(toRow);
}

export async function createCharacter(
  userId: string,
  workId: string,
  input: CharacterInput,
): Promise<CharacterRow> {
  const db = await getDb();
  await assertWorkOwned(db, userId, workId);
  if (input.name.trim() === "") throw new Error("名前は必須です");
  const [row] = await db
    .insert(characters)
    .values({
      id: crypto.randomUUID(),
      workId,
      name: input.name.trim(),
      kana: input.kana?.trim() ?? "",
      aliases: JSON.stringify(input.aliases ?? []),
      color: input.color ?? null,
      role: input.role?.trim() ?? "",
      age: input.age?.trim() ?? "",
      appearance: input.appearance?.trim() ?? "",
      personality: input.personality?.trim() ?? "",
      background: input.background?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
    })
    .returning();
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, workId));
  return toRow(row);
}

export async function updateCharacter(
  userId: string,
  characterId: string,
  input: CharacterInput,
): Promise<CharacterRow> {
  const db = await getDb();
  await assertCharacterOwned(db, userId, characterId);
  if (input.name.trim() === "") throw new Error("名前は必須です");
  const [row] = await db
    .update(characters)
    .set({
      name: input.name.trim(),
      kana: input.kana?.trim() ?? "",
      aliases: JSON.stringify(input.aliases ?? []),
      color: input.color ?? null,
      role: input.role?.trim() ?? "",
      age: input.age?.trim() ?? "",
      appearance: input.appearance?.trim() ?? "",
      personality: input.personality?.trim() ?? "",
      background: input.background?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
      updatedAt: new Date(),
    })
    .where(eq(characters.id, characterId))
    .returning();
  return toRow(row);
}

export async function deleteCharacter(userId: string, characterId: string): Promise<void> {
  const db = await getDb();
  await assertCharacterOwned(db, userId, characterId);
  // 人物画像の行は CASCADE で消えるが KV 実体は残るため、後で消す
  const imageKeys = await collectImageKeysForCharacter(characterId);
  await db.delete(characters).where(eq(characters.id, characterId));
  await deleteImagesBestEffort(imageKeys);
}
