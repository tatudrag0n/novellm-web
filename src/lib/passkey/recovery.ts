import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { passkeyRecoveryCodes, passkeyRecoveryTokens } from "@/lib/db/schema";

/** 紛らわしい文字(0/O, 1/I など)を除いたアルファベット */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 12;
const TOKEN_TTL_MS = 10 * 60 * 1000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

export function generateRecoveryCode(): string {
  // ALPHABET はちょうど32文字で 256 % 32 === 0 のため、b % 32 に偏りはない
  // (CodeQL js/biased-cryptographic-random はこの前提を見ない誤検知)
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  let raw = "";
  for (const b of bytes) raw += ALPHABET[b % ALPHABET.length];
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => generateRecoveryCode());
}

/** 入力ゆれ(小文字・空白・ハイフン)を吸収する */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function hashRecoveryCode(code: string): Promise<string> {
  return sha256(normalizeRecoveryCode(code));
}

/** 既存のコードをすべて破棄して新しいコードを保存する */
export async function replaceRecoveryCodes(userId: string, codes: string[]): Promise<void> {
  const db = await getDb();
  const hashes = await Promise.all(codes.map((c) => hashRecoveryCode(c)));
  await db.delete(passkeyRecoveryCodes).where(eq(passkeyRecoveryCodes.userId, userId));
  await db.insert(passkeyRecoveryCodes).values(
    hashes.map((codeHash) => ({
      id: crypto.randomUUID(),
      userId,
      codeHash,
    })),
  );
}

export async function countUnusedRecoveryCodes(userId: string): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ id: passkeyRecoveryCodes.id })
    .from(passkeyRecoveryCodes)
    .where(
      and(eq(passkeyRecoveryCodes.userId, userId), isNull(passkeyRecoveryCodes.usedAt)),
    );
  return rows.length;
}

/** コードを 1 回だけ有効として消費する */
export async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== CODE_LENGTH) return false;
  const db = await getDb();
  const row = (
    await db
      .select({ id: passkeyRecoveryCodes.id })
      .from(passkeyRecoveryCodes)
      .where(
        and(
          eq(passkeyRecoveryCodes.userId, userId),
          eq(passkeyRecoveryCodes.codeHash, await hashRecoveryCode(code)),
          isNull(passkeyRecoveryCodes.usedAt),
        ),
      )
      .limit(1)
  )[0];
  if (!row) return false;
  const updated = await db
    .update(passkeyRecoveryCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(passkeyRecoveryCodes.id, row.id), isNull(passkeyRecoveryCodes.usedAt)))
    .returning({ id: passkeyRecoveryCodes.id });
  return updated.length > 0;
}

export async function clearRecoveryCodes(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(passkeyRecoveryCodes).where(eq(passkeyRecoveryCodes.userId, userId));
}

export async function createRecoveryToken(userId: string): Promise<string> {
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const db = await getDb();
  await db.insert(passkeyRecoveryTokens).values({
    tokenHash: await sha256(token),
    userId,
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
  });
  return token;
}

/** トークンを消費せずに検証する(登録オプション取得で使う) */
export async function findRecoveryToken(
  token: string,
): Promise<{ userId: string } | null> {
  if (token === "") return null;
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(passkeyRecoveryTokens)
      .where(
        and(
          eq(passkeyRecoveryTokens.tokenHash, await sha256(token)),
          isNull(passkeyRecoveryTokens.usedAt),
        ),
      )
      .limit(1)
  )[0];
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  return { userId: row.userId };
}

/** 再登録の完了時にトークンを消費する */
export async function consumeRecoveryToken(
  token: string,
): Promise<{ userId: string } | null> {
  const found = await findRecoveryToken(token);
  if (!found) return null;
  const db = await getDb();
  const updated = await db
    .update(passkeyRecoveryTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passkeyRecoveryTokens.tokenHash, await sha256(token)),
        isNull(passkeyRecoveryTokens.usedAt),
      ),
    )
    .returning({ userId: passkeyRecoveryTokens.userId });
  return updated[0] ? { userId: updated[0].userId } : null;
}
