import { and, asc, eq } from "drizzle-orm";
import { getDb, type AppDb } from "@/lib/db";
import { userApiKeys, users } from "@/lib/db/schema";
import { decryptApiKey, encryptApiKey, maskApiKey } from "@/lib/crypto/key-vault";
import type { ProviderInput } from "./validate";
import type {
  ProviderKind,
  ProviderProtocol,
  ProviderRecord,
  ProviderWithKey,
} from "./types";

export type { ProviderRecord, ProviderWithKey } from "./types";

function unauthenticated(): Error & { code: string } {
  const err = new Error("ログイン情報が見つかりません。もう一度ログインしてください。") as Error & {
    code: string;
  };
  err.code = "UNAUTHENTICATED";
  return err;
}

/**
 * users 行の存在を確認する。
 * ここで行を作ってはいけない（AI 設定の保存が幽霊アカウントを生み、
 * 以後のパスキーログインと id が衝突してログインできなくなる）。
 */
async function requireUserRow(db: AppDb, userId: string): Promise<void> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw unauthenticated();
}

function toRecord(row: typeof userApiKeys.$inferSelect): ProviderRecord {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    baseUrl: row.baseUrl,
    model: row.model,
    protocol: row.protocol as ProviderProtocol,
    kind: row.kind as ProviderKind,
    keyMask: row.keyMask,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listProviders(
  userId: string,
  kind?: ProviderKind,
): Promise<ProviderRecord[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(userApiKeys)
    .where(
      kind
        ? and(eq(userApiKeys.userId, userId), eq(userApiKeys.kind, kind))
        : eq(userApiKeys.userId, userId),
    );
  return rows
    .map(toRecord)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveProvider(
  userId: string,
  input: ProviderInput,
): Promise<ProviderRecord> {
  const db = await getDb();
  await requireUserRow(db, userId);

  const existing = input.id
    ? (
        await db
          .select()
          .from(userApiKeys)
          .where(and(eq(userApiKeys.id, input.id), eq(userApiKeys.userId, userId)))
          .limit(1)
      )[0]
    : undefined;

  if (input.id && !existing) throw new Error("プロバイダーが見つかりません");

  let encryptedKey = existing?.encryptedKey;
  let keyMask = existing?.keyMask;
  let keyVersion = existing?.keyVersion ?? 1;

  if (input.apiKey) {
    const encrypted = await encryptApiKey(input.apiKey);
    encryptedKey = encrypted.payload;
    keyVersion = encrypted.version;
    keyMask = maskApiKey(input.apiKey);
  }
  if (!encryptedKey || !keyMask) throw new Error("API キーは必須です");

  const now = new Date();
  if (existing) {
    const [row] = await db
      .update(userApiKeys)
      .set({
        provider: input.provider,
        label: input.label,
        baseUrl: input.baseUrl,
        model: input.model,
        protocol: input.protocol,
        kind: input.kind,
        encryptedKey,
        keyMask,
        keyVersion,
        updatedAt: now,
      })
      .where(and(eq(userApiKeys.id, existing.id), eq(userApiKeys.userId, userId)))
      .returning();
    return toRecord(row);
  }

  try {
    const [row] = await db
      .insert(userApiKeys)
      .values({
        id: crypto.randomUUID(),
        userId,
        provider: input.provider,
        label: input.label,
        baseUrl: input.baseUrl,
        model: input.model,
        protocol: input.protocol,
        kind: input.kind,
        encryptedKey,
        keyMask,
        keyVersion,
      })
      .returning();
    return toRecord(row);
  } catch (e) {
    const message = (e as Error).message;
    if (message.includes("user_api_keys_user_label_uq")) {
      throw new Error(`ラベル「${input.label}」は既に使われています`);
    }
    throw e;
  }
}

export async function deleteProvider(userId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const where = and(eq(userApiKeys.id, id), eq(userApiKeys.userId, userId));
  const existing = await db.select({ id: userApiKeys.id }).from(userApiKeys).where(where).limit(1);
  if (existing.length === 0) return false;
  await db.delete(userApiKeys).where(where);
  return true;
}

/** 接続テストなど、復号したキーが必要な場面でのみ使う */
export async function getProviderWithKey(
  userId: string,
  id: string,
): Promise<ProviderWithKey | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(userApiKeys)
      .where(and(eq(userApiKeys.id, id), eq(userApiKeys.userId, userId)))
      .limit(1)
  )[0];
  if (!row) return null;
  return {
    ...toRecord(row),
    apiKey: await decryptApiKey(row.encryptedKey, row.keyVersion),
  };
}

/**
 * AI 呼び出し用のプロバイダーを解決する。
 * providerId 指定がなければ最初に登録したプロバイダーを使う。
 */
export async function getDefaultProviderWithKey(
  userId: string,
  providerId?: string,
  kind: ProviderKind = "text",
): Promise<ProviderWithKey | null> {
  const db = await getDb();
  const row = providerId
    ? (
        await db
          .select()
          .from(userApiKeys)
          .where(
            and(
              eq(userApiKeys.id, providerId),
              eq(userApiKeys.userId, userId),
              eq(userApiKeys.kind, kind),
            ),
          )
          .limit(1)
      )[0]
    : (
        await db
          .select()
          .from(userApiKeys)
          .where(and(eq(userApiKeys.userId, userId), eq(userApiKeys.kind, kind)))
          .orderBy(asc(userApiKeys.createdAt))
          .limit(1)
      )[0];
  if (!row) return null;
  return {
    ...toRecord(row),
    apiKey: await decryptApiKey(row.encryptedKey, row.keyVersion),
  };
}

/** 画像生成用のプロバイダー(kind=image) */
export async function getDefaultImageProviderWithKey(
  userId: string,
  providerId?: string,
): Promise<ProviderWithKey | null> {
  return getDefaultProviderWithKey(userId, providerId, "image");
}
