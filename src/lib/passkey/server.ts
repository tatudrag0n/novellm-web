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
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { passkeyLoginTokens, users, webauthnCredentials } from "@/lib/db/schema";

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
    .values({ id: crypto.randomUUID(), email: email.trim().toLowerCase(), name })
    .returning();
  return row;
}

async function listCredentials(userId: string) {
  const db = await getDb();
  return db.select().from(webauthnCredentials).where(eq(webauthnCredentials.userId, userId));
}

export async function createRegistrationOptions(input: { email: string; name?: string }) {
  const email = input.email.trim().toLowerCase();
  if (email === "") throw new Error("メールアドレスを入力してください");

  let user = await findUserByEmail(email);
  if (user) {
    throw new Error("このメールアドレスは既に登録されています。ログインしてください。");
  }
  user = await createUser(email, input.name?.trim() || email.split("@")[0]);

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpId(),
    userID: new TextEncoder().encode(user.id),
    userName: email,
    userDisplayName: input.name?.trim() || email,
    attestationType: "none",
    excludeCredentials: [],
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });
  return { options, userId: user.id };
}

export async function verifyRegistration(
  credential: RegistrationResponseJSON,
  expectedChallenge: string,
  userId: string,
): Promise<void> {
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
  const db = await getDb();
  await db.insert(webauthnCredentials).values({
    id: cred.id,
    userId,
    publicKey: bytesToBase64Url(cred.publicKey),
    counter: cred.counter,
    transports: JSON.stringify(cred.transports ?? []),
  });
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
      transports: JSON.parse(c.transports) as string[],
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
      transports: JSON.parse(row.transports) as string[],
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
