import { auth } from "@/auth";

/** ログイン中のユーザー ID。未ログインなら null */
export async function getCurrentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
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
  return null;
}
