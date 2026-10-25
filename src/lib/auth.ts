/**
 * 認証の暫定実装。
 * TODO: Auth.js (Google / メールリンク) のセッションに置き換える。
 * それまでは開発用の固定ユーザーを使う。
 */
export const DEV_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEV_USER_EMAIL = "dev@novellm.local";

export async function getCurrentUserId(): Promise<string> {
  return DEV_USER_ID;
}

export async function getCurrentUser(): Promise<{ id: string; email: string }> {
  return { id: DEV_USER_ID, email: DEV_USER_EMAIL };
}
