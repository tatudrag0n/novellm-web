import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { hashPassword, validPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/rate-limit";

const DUMMY_HASH = `pbkdf2-sha256$600000$${"00".repeat(16)}$${"00".repeat(32)}`;

export async function authenticatePassword(email: unknown, password: unknown) {
  if (typeof email !== "string" || email.length > 254 || !validPassword(password)) return null;
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  const key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!(await checkRateLimit(`password-login:${key}`, 10, 300))) return null;
  const db = await getDb();
  const rows = await db.all<{ id: string; email: string; name: string | null; password_hash: string }>(sql`
    SELECT u.id, u.email, u.name, p.password_hash
    FROM users u JOIN password_credentials p ON p.user_id = u.id
    WHERE lower(u.email) = ${normalized} LIMIT 2
  `);
  const user = rows.length === 1 ? rows[0] : undefined;
  const matched = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !matched) return null;
  return { id: user.id, email: user.email, name: user.name };
}

/** Only call after verifying the session user and same-origin request. */
export async function saveAccountPassword(userId: string, password: unknown, currentPassword: unknown): Promise<boolean> {
  if (!validPassword(password)) return false;
  if (!(await checkRateLimit(`password-change:${userId}`, 5, 300))) return false;
  const db = await getDb();
  const rows = await db.all<{ password_hash: string | null }>(sql`
    SELECT p.password_hash FROM users u
    LEFT JOIN password_credentials p ON p.user_id = u.id
    WHERE u.id = ${userId}
  `);
  if (rows.length !== 1) return false;
  const previous = rows[0].password_hash;
  if (previous && (typeof currentPassword !== "string" || !(await verifyPassword(currentPassword, previous)))) return false;
  const hashed = await hashPassword(password);
  if (previous) {
    const changed = await db.all<{ user_id: string }>(sql`
      UPDATE password_credentials SET password_hash = ${hashed}, updated_at = unixepoch()
      WHERE user_id = ${userId} AND password_hash = ${previous} RETURNING user_id
    `);
    return changed.length === 1;
  }
  const inserted = await db.all<{ user_id: string }>(sql`
    INSERT INTO password_credentials (user_id, password_hash) VALUES (${userId}, ${hashed})
    ON CONFLICT(user_id) DO NOTHING RETURNING user_id
  `);
  return inserted.length === 1;
}
