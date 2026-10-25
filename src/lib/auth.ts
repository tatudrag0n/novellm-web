import { auth } from "@/auth";

/** 開発用の固定ユーザー(AUTH_DEV_LOGIN 有効時のみ) */
export const DEV_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEV_USER_EMAIL = "dev@novellm.local";

function devLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.AUTH_DEV_LOGIN === "true";
}

/** ログイン中のユーザー ID。未ログインかつ開発用ログイン無効なら null */
export async function getCurrentUserId(): Promise<string | null> {
  const session = await auth();
  if (session?.user?.id) return session.user.id;
  if (devLoginEnabled()) return DEV_USER_ID;
  return null;
}

export async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("ログインが必要です");
  return userId;
}

export async function getCurrentUser(): Promise<{ id: string; email: string } | null> {
  const session = await auth();
  if (session?.user?.id && session.user.email) {
    return { id: session.user.id, email: session.user.email };
  }
  if (devLoginEnabled()) return { id: DEV_USER_ID, email: DEV_USER_EMAIL };
  return null;
}
