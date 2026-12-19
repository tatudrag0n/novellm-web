import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { and, eq } from "drizzle-orm";
import { normalizeTransports, parseStoredTransports } from "@/lib/passkey/client";
import { getDb } from "@/lib/db";
import { passkeyLoginTokens, users, webauthnCredentials } from "@/lib/db/schema";
import { hasPassword } from "@/lib/password";
import { betaTesterFlagForNewUser } from "@/lib/beta";

const RP_NAME = "Novellm";

export function rpId(): string {
  return (
    process.env.PASSKEY_RP_ID ??
    (process.env.NODE_ENV === "production" ? "novellm.mct-official.com" : "localhost")
  );
}

export function expectedOrigin(): string {
  return (
    process.env.PASSKEY_ORIGIN ??
    (process.env.NODE_ENV === "production"
      ? "https://novellm.mct-official.com"
      : "http://localhost:3000")
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

export async function findUserByEmail(email: string) {
  const db = await getDb();
  return (
    await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1)
  )[0] ?? null;
}

async function createUser(email: string, name: string) {
  const db = await getDb();
  const [row] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      email: email.trim().toLowerCase(),
      name,
      termsAcceptedAt: new Date(),
      isBetaTester: betaTesterFlagForNewUser(),
    })
    .returning();
  return row;
}

async function listCredentials(userId: string) {
  const db = await getDb();
  return db.select().from(webauthnCredentials).where(eq(webauthnCredentials.userId, userId));
}

export async function createRegistrationOptions(input: {
  email: string;
  name?: string;
  acceptedTerms?: boolean;
  ageDeclared?: boolean;
}) {
  const email = input.email.trim().toLowerCase();
  if (email === "") throw new Error("メールアドレスを入力してください");
  if (input.acceptedTerms !== true) {
    throw new Error("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
  }
  if (input.ageDeclared !== true) {
    throw new Error("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
  }

  let user = await findUserByEmail(email);
  if (user) {
    // パスキーが 1 本も無い既存行は「登録が途中で中断されたアカウント」。
    // ここで弾くとログインも再登録もできない行き止まりになるため、そのまま再利用する。
    // ただしパスワード設定済みのユーザーは再利用しない。再利用を許すと、他人が同じメール
    // アドレスでパスキーを登録してアカウントを乗っ取れてしまうため。
    const existing = await listCredentials(user.id);
    if (existing.length > 0 || (await hasPassword(user.id))) {
      throw new Error("このメールアドレスは既に登録されています。ログインしてください。");
    }
    // 中断された行の再利用も新規登録として扱い、ベータ期間中なら付与する
    const db = await getDb();
    await db
      .update(users)
      .set({ isBetaTester: betaTesterFlagForNewUser() })
      .where(eq(users.id, user.id));
  } else {
    user = await createUser(email, input.name?.trim() || email.split("@")[0]);
  }

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpId(),
    userID: new TextEncoder().encode(user.id),
    userName: email,
    userDisplayName: input.name?.trim() || email,
    attestationType: "none",
    excludeCredentials: [],
    authenticatorSelection: {
      // メール未入力(discoverable credential)でもログインできるように、
      // 端末内に保存されるパスキー(resident key)を必須にする。
      residentKey: "required",
      userVerification: "preferred",
    },
  });
  return { options, userId: user.id };
}

export async function createAddCredentialOptions(userId: string) {
  const db = await getDb();
  const user = (
    await db.select().from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!user) throw new Error("ユーザーが見つかりません");
  const credentials = await listCredentials(user.id);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpId(),
    userID: new TextEncoder().encode(user.id),
    userName: user.email,
    userDisplayName: user.name ?? user.email,
    attestationType: "none",
    excludeCredentials: credentials.map((c) => ({
      id: c.id,
      transports: parseStoredTransports(c.transports),
    })),
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "preferred",
    },
  });
  return { options, userId: user.id };
}

interface VerifiedCredential {
  id: string;
  publicKey: string;
  counter: number;
  transports: string[];
}

async function verifyRegistrationData(
  credential: RegistrationResponseJSON,
  expectedChallenge: string,
): Promise<VerifiedCredential> {
  const verification = await verifyRegistrationResponse({
    response: credential,
    expectedChallenge,
    expectedOrigin: expectedOrigin(),
    expectedRPID: rpId(),
  });
  if (!verification.verified || !verification.registrationInfo) {
    throw new Error("パスキーの登録に失敗しました");
  }
  const { credential: cred } = verification.registrationInfo;
  return {
    id: cred.id,
    publicKey: bytesToBase64Url(cred.publicKey),
    counter: cred.counter,
    transports: cred.transports ?? [],
  };
}

export async function verifyRegistration(
  credential: RegistrationResponseJSON,
  expectedChallenge: string,
  userId: string,
): Promise<void> {
  const cred = await verifyRegistrationData(credential, expectedChallenge);
  const db = await getDb();
  await db.insert(webauthnCredentials).values({
    id: cred.id,
    userId,
    publicKey: cred.publicKey,
    counter: cred.counter,
    transports: JSON.stringify(normalizeTransports(cred.transports)),
  });
}

/**
 * 復旧時: 既存のパスキーをすべて削除し、新しい 1 本に置き換える。
 * (紛失した端末のパスキーを無効化するため)
 */
export async function replaceUserCredentials(
  credential: RegistrationResponseJSON,
  expectedChallenge: string,
  userId: string,
): Promise<void> {
  const cred = await verifyRegistrationData(credential, expectedChallenge);
  const db = await getDb();
  await db.delete(webauthnCredentials).where(eq(webauthnCredentials.userId, userId));
  await db.insert(webauthnCredentials).values({
    id: cred.id,
    userId,
    publicKey: cred.publicKey,
    counter: cred.counter,
    transports: JSON.stringify(normalizeTransports(cred.transports)),
  });
}

/** 復旧コード確認後のパスキー再登録オプション */
export async function createRecoveryRegistrationOptions(userId: string) {
  const db = await getDb();
  const user = (
    await db.select().from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!user) throw new Error("ユーザーが見つかりません");
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpId(),
    userID: new TextEncoder().encode(user.id),
    userName: user.email,
    userDisplayName: user.name ?? user.email,
    attestationType: "none",
    excludeCredentials: [],
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "preferred",
    },
  });
  return options;
}

export async function listCredentialSummaries(userId: string) {
  const rows = await listCredentials(userId);
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    transports: parseStoredTransports(row.transports),
  }));
}

export async function deleteCredential(userId: string, credentialId: string): Promise<void> {
  const db = await getDb();
  const rows = await listCredentials(userId);
  if (rows.length <= 1) {
    throw new Error("最後のパスキーは削除できません");
  }
  if (!rows.some((row) => row.id === credentialId)) {
    throw new Error("パスキーが見つかりません");
  }
  await db
    .delete(webauthnCredentials)
    .where(
      and(eq(webauthnCredentials.id, credentialId), eq(webauthnCredentials.userId, userId)),
    );
}

export async function createAuthenticationOptions(email?: string) {
  let allowCredentials:
    | Array<{ id: string; transports?: string[] }>
    | undefined;

  if (email && email.trim() !== "") {
    const user = await findUserByEmail(email);
    if (!user) throw new Error("このメールアドレスのパスキーが登録されていません");
    const credentials = await listCredentials(user.id);
    if (credentials.length === 0) {
      throw new Error("このメールアドレスのパスキーが登録されていません");
    }
    allowCredentials = credentials.map((c) => ({
      id: c.id,
      transports: parseStoredTransports(c.transports),
    }));
  }

  const options = await generateAuthenticationOptions({
    rpID: rpId(),
    allowCredentials,
    userVerification: "preferred",
  });
  return { options };
}

export async function verifyAuthentication(
  credential: AuthenticationResponseJSON,
  expectedChallenge: string,
): Promise<{ userId: string }> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.id, credential.id))
      .limit(1)
  )[0];
  if (!row) throw new Error("パスキーが見つかりません");

  const verification = await verifyAuthenticationResponse({
    response: credential,
    expectedChallenge,
    expectedOrigin: expectedOrigin(),
    expectedRPID: rpId(),
    credential: {
      id: row.id,
      publicKey: base64UrlToBytes(row.publicKey),
      counter: row.counter,
      transports: parseStoredTransports(row.transports),
    },
  });
  if (!verification.verified) throw new Error("パスキーの認証に失敗しました");

  await db
    .update(webauthnCredentials)
    .set({ counter: verification.authenticationInfo.newCounter })
    .where(eq(webauthnCredentials.id, row.id));
  return { userId: row.userId };
}

export async function createLoginToken(userId: string): Promise<string> {
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Base64Url(token);
  const db = await getDb();
  await db.insert(passkeyLoginTokens).values({
    tokenHash,
    userId,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  return token;
}

export async function consumeLoginToken(token: string) {
  if (token === "") return null;
  const tokenHash = await sha256Base64Url(token);
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(passkeyLoginTokens)
      .where(eq(passkeyLoginTokens.tokenHash, tokenHash))
      .limit(1)
  )[0];
  if (!row || row.usedAt !== null) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  await db
    .update(passkeyLoginTokens)
    .set({ usedAt: new Date() })
    .where(eq(passkeyLoginTokens.tokenHash, tokenHash));
  return (
    await db.select().from(users).where(eq(users.id, row.userId)).limit(1)
  )[0] ?? null;
}
