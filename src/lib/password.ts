import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userPasswords, users, webauthnCredentials } from "@/lib/db/schema";
import { checkRateLimit } from "@/lib/rate-limit";
import { betaTesterFlagForNewUser } from "@/lib/beta";

/**
 * メールアドレス + パスワードでの登録・ログイン。
 *
 * パスキーが使えない環境のための経路で、パスキーと併用できる。
 * ハッシュは Web Crypto の PBKDF2-SHA256 のみを使う(Workers / Node の両方で動く)。
 */

const ALGORITHM = "pbkdf2-sha256";

/**
 * PBKDF2-SHA256 の反復回数の上限。Cloudflare Workers 本番はこれを超えると
 * `NotSupportedError`("Pbkdf2 failed: iteration counts above 100000 are not supported")
 * を投げるため、保存するハッシュの反復回数は必ずこの値以下にする。
 *
 * ローカルの Node / workerd にはこの上限が無いのでテストでは検出できない。
 * 値を上げると本番でだけパスワード設定・ログインが 500 になる。上げないこと。
 * 参考: https://community.cloudflare.com/t/pbkdf2-iteration-limit-on-workers-free/965725
 */
export const MAX_SUPPORTED_ITERATIONS = 100_000;
const ITERATIONS = MAX_SUPPORTED_ITERATIONS;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;
const MAX_BYTES = 200;

/** 最低限の形式チェック。厳密な検証は API 側の zod に任せる */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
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

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** 想定外の失敗をユーザー向けの文言に置き換えるときのメッセージ */
export const PASSWORD_PROCESSING_ERROR_MESSAGE =
  "パスワードの処理に失敗しました。少し時間をおいて再試行してください";

/** ハッシュ化・検証がプラットフォーム都合で失敗したとき(呼び出し側は 500 として扱う) */
export class PasswordProcessingError extends Error {
  readonly code = "PASSWORD_PROCESSING";

  constructor() {
    super(PASSWORD_PROCESSING_ERROR_MESSAGE);
    this.name = "PasswordProcessingError";
  }
}

/** "pbkdf2-sha256$100000$<salt>$<hash>" 形式で保存する */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  let hash: Uint8Array<ArrayBuffer>;
  try {
    hash = await derive(password, salt, ITERATIONS);
  } catch {
    // プラットフォームの生メッセージ(例: "Pbkdf2 failed: ...")はユーザーに見せない
    throw new PasswordProcessingError();
  }
  return `${ALGORITHM}$${ITERATIONS}$${bytesToBase64Url(salt)}$${bytesToBase64Url(hash)}`;
}

interface ParsedHash {
  iterations: number;
  salt: Uint8Array<ArrayBuffer>;
  hash: Uint8Array<ArrayBuffer>;
}

function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split("$");
  if (parts.length !== 4) return null;
  const [algorithm, rawIterations, rawSalt, rawHash] = parts;
  if (algorithm !== ALGORITHM) return null;
  if (!/^\d+$/.test(rawIterations)) return null;
  const iterations = Number(rawIterations);
  if (!Number.isSafeInteger(iterations) || iterations <= 0) return null;
  if (rawSalt === "" || rawHash === "") return null;
  try {
    return {
      iterations,
      salt: base64UrlToBytes(rawSalt),
      hash: base64UrlToBytes(rawHash),
    };
  } catch {
    return null;
  }
}

/** 定数時間比較(XOR の蓄積)。長さが違う場合も早期 return しない */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  // Workers 本番は上限超えの反復回数を処理できず NotSupportedError を投げる。
  // 古い(上限超えの)保存値を持っていても 500 にせず、ログイン失敗として扱う。
  if (parsed.iterations > MAX_SUPPORTED_ITERATIONS) return false;
  try {
    const derived = await derive(password, parsed.salt, parsed.iterations);
    return timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  }
}

/** 入力内容の検証エラー。メッセージはそのままユーザーに返してよい */
export class PasswordValidationError extends Error {
  readonly code = "PASSWORD_INVALID";

  constructor(message: string) {
    super(message);
    this.name = "PasswordValidationError";
  }
}

/** 強度チェック。問題があれば日本語メッセージ付きの Error を投げる */
export function validatePassword(password: string, email?: string): void {
  if (typeof password !== "string" || password === "") {
    throw new PasswordValidationError("パスワードを入力してください");
  }
  if (Array.from(password).length < MIN_LENGTH) {
    throw new PasswordValidationError("パスワードは8文字以上で入力してください");
  }
  if (Array.from(password).length > MAX_LENGTH) {
    throw new PasswordValidationError("パスワードは128文字以内で入力してください");
  }
  if (new TextEncoder().encode(password).length > MAX_BYTES) {
    throw new PasswordValidationError("パスワードが長すぎます");
  }
  if (password.trim() === "") {
    throw new PasswordValidationError("パスワードに空白以外の文字を含めてください");
  }
  if (email !== undefined && email.trim() !== "") {
    if (password.toLowerCase() === normalizeEmail(email)) {
      throw new PasswordValidationError("パスワードはメールアドレスと同じにできません");
    }
  }
}

/**
 * 既存アカウントに登録しようとしたときに投げるエラー。
 * API 側はこれを 409 + code "EMAIL_TAKEN" に対応させる。
 */
export const EMAIL_TAKEN_MESSAGE =
  "このメールアドレスは既に登録されています。パスキーでログインした端末の「設定 › セキュリティ」でパスワードを設定すると、以後ここからログインできます。パスワードを設定済みの場合はログインしてください。";

export class EmailTakenError extends Error {
  readonly code = "EMAIL_TAKEN";

  constructor() {
    super(EMAIL_TAKEN_MESSAGE);
    this.name = "EmailTakenError";
  }
}

/** 新規作成 ("create") か、ログイン済み本人によるパスワード設定 ("set") か */
export type PasswordRegistrationMode = "create" | "set";

/** ログイン中のセッション(本人確認にだけ使う) */
export interface PasswordSession {
  id: string;
  email: string;
}

/**
 * メールアドレス + パスワードで新規登録する。
 *
 * 既存行の扱い:
 * - セッションのメールアドレスが入力と一致する本人 → その行にパスワードを設定する(mode: "set")
 * - それ以外で既存行がある(パスキー・パスワードの有無を問わない) → EmailTakenError で弾く
 * - 既存行が無い → 新規作成する(mode: "create")
 */
export async function registerWithPassword(input: {
  email: string;
  name?: string;
  password: string;
  acceptedTerms?: boolean;
  ageDeclared?: boolean;
  session?: PasswordSession;
}): Promise<{ id: string; email: string; name: string | null; mode: PasswordRegistrationMode }> {
  const email = normalizeEmail(input.email);
  if (email === "") throw new PasswordValidationError("メールアドレスを入力してください");
  if (!EMAIL_PATTERN.test(email)) throw new PasswordValidationError("メールアドレスが不正です");
  if (input.acceptedTerms !== true) {
    throw new PasswordValidationError("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
  }
  if (input.ageDeclared !== true) {
    throw new PasswordValidationError("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
  }
  validatePassword(input.password, email);

  const db = await getDb();
  const existing =
    (await db.select().from(users).where(eq(users.email, email)).limit(1))[0] ?? null;

  let userId: string;
  let name: string | null;
  let mode: PasswordRegistrationMode;

  if (existing) {
    // ログイン済み本人のメールアドレスと一致するときだけ「パスワード設定」として通す。
    // セッションが無い / 別のメールアドレス / 別ユーザーの ID のときは乗っ取り防止のため拒否する。
    const isSelf =
      input.session !== undefined &&
      normalizeEmail(input.session.email) === email &&
      input.session.id === existing.id;
    if (isSelf) {
      mode = "set";
    } else {
      const credentials = await db
        .select({ id: webauthnCredentials.id })
        .from(webauthnCredentials)
        .where(eq(webauthnCredentials.userId, existing.id));
      // パスキーもパスワードも無い行(登録が中断された行)だけは従来どおり再利用する
      if (credentials.length > 0 || (await hasPassword(existing.id))) {
        throw new EmailTakenError();
      }
      mode = "create";
    }
    userId = existing.id;
    name = existing.name ?? null;
  } else {
    userId = crypto.randomUUID();
    name = input.name?.trim() || email.split("@")[0];
    mode = "create";
    await db.insert(users).values({
      id: userId,
      email,
      name,
      termsAcceptedAt: new Date(),
      isBetaTester: betaTesterFlagForNewUser(),
    });
  }

  if (mode === "create" && existing) {
    // 登録が中断された行の再利用も新規登録として扱い、ベータ期間中なら付与する
    await db
      .update(users)
      .set({ isBetaTester: betaTesterFlagForNewUser() })
      .where(eq(users.id, userId));
  }

  await setPassword(userId, input.password);
  return { id: userId, email, name, mode };
}

/**
 * 存在しないメールアドレスでも同じだけ計算するためのダミー保存値。
 * ソルト・ハッシュとも全ゼロで、どの入力とも一致しない。
 */
const DUMMY_HASH = `${ALGORITHM}$${ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;

/** ログイン試行の上限。アカウント単位と IP 単位の両方で絞る */
const LOGIN_ATTEMPT_LIMIT = 10;
const LOGIN_WINDOW_SECONDS = 600;

/**
 * パスワードでのログイン検証。成功時のみユーザー情報を返す。
 *
 * 失敗の理由(未登録 / パスワード違い / 試行回数超過)は区別せず null を返す。
 * 呼び出し側も同じメッセージを出すこと。
 */
export async function verifyPasswordLogin(
  email: string,
  password: string,
  options: { clientIp?: string } = {},
): Promise<{ id: string; email: string; name: string | null } | null> {
  const normalized = normalizeEmail(email);
  if (normalized === "" || password === "") return null;

  const limitKeys = [`password-login:${normalized}`];
  // IP が取れない環境(ローカル開発など)で全員が同じ枠を共有しないようにする
  if (options.clientIp !== undefined && options.clientIp !== "" && options.clientIp !== "unknown") {
    limitKeys.push(`password-login-ip:${options.clientIp}`);
  }
  for (const key of limitKeys) {
    if (!(await checkRateLimit(key, LOGIN_ATTEMPT_LIMIT, LOGIN_WINDOW_SECONDS))) return null;
  }

  const db = await getDb();
  const row = (
    await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: userPasswords.passwordHash,
      })
      .from(users)
      .innerJoin(userPasswords, eq(userPasswords.userId, users.id))
      .where(eq(users.email, normalized))
      .limit(1)
  )[0];
  if (!row) {
    // 未登録かどうかが応答時間から分からないように、ダミー値でも同じ計算をする
    await verifyPassword(password, DUMMY_HASH);
    return null;
  }

  const ok = await verifyPassword(password, row.passwordHash);
  if (!ok) return null;
  return { id: row.id, email: row.email, name: row.name };
}

export async function hasPassword(userId: string): Promise<boolean> {
  const db = await getDb();
  const row = (
    await db
      .select({ userId: userPasswords.userId })
      .from(userPasswords)
      .where(eq(userPasswords.userId, userId))
      .limit(1)
  )[0];
  return row !== undefined;
}

export async function setPassword(userId: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  await db
    .insert(userPasswords)
    .values({ userId, passwordHash })
    .onConflictDoUpdate({
      target: userPasswords.userId,
      set: { passwordHash, updatedAt: new Date() },
    });
}

/**
 * パスワードの設定・変更。
 * 既にパスワードがある場合は現在のパスワードを要求する(パスキーのみのユーザーは不要)。
 */
export async function changePassword(
  userId: string,
  input: { currentPassword?: string; newPassword: string },
): Promise<void> {
  const db = await getDb();
  const current = (
    await db
      .select({ passwordHash: userPasswords.passwordHash })
      .from(userPasswords)
      .where(eq(userPasswords.userId, userId))
      .limit(1)
  )[0];

  if (current) {
    const currentPassword = input.currentPassword ?? "";
    if (currentPassword === "") throw new PasswordValidationError("現在のパスワードを入力してください");
    if (!(await verifyPassword(currentPassword, current.passwordHash))) {
      throw new PasswordValidationError("現在のパスワードが正しくありません");
    }
  }

  const user = (
    await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
  )[0];
  if (!user) throw new PasswordValidationError("ユーザーが見つかりません");

  validatePassword(input.newPassword, user.email);
  await setPassword(userId, input.newPassword);
}
