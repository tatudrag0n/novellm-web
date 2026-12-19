import { eq } from "drizzle-orm";
import { BETA_FULL_ACCESS } from "@/lib/beta-access";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

/**
 * ベータテスター判定。
 *
 * - ベータ期間中に登録した全員がベータテスターで、正式版移行後も保持する
 *   （users.is_beta_tester に永続化。既存ユーザーは migration 0008 で全員 1 に
 *   バックフィル済み）
 * - ベータ終了時は src/lib/beta-access.ts の BETA_FULL_ACCESS を false に
 *   変える一箇所だけでよい。新規登録への付与が止まり、ベータ期間中の
 *   全機能解放も同時に終わって通常のプラン制限に戻る。
 *   既存のベータテスターのフラグはそのまま残る
 */
export const BETA_SIGNUP_OPEN = BETA_FULL_ACCESS;

/** 新規登録ユーザーへ付ける is_beta_tester の値（ベータ期間中は 1） */
export function betaTesterFlagForNewUser(signupOpen: boolean = BETA_SIGNUP_OPEN): number {
  return signupOpen ? 1 : 0;
}

/**
 * ログイン中ユーザーがベータテスターかどうかをサーバー側で判定する。
 * 未ログイン・不明・DB エラー時は false（限定テーマは出さない側に倒す）。
 */
export async function isBetaTester(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    const db = await getDb();
    const rows = await db
      .select({ isBetaTester: users.isBetaTester })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return rows[0]?.isBetaTester === 1;
  } catch {
    return false;
  }
}
