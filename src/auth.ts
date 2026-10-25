import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const providers: NextAuthConfig["providers"] = [];

// Google ログイン(本番用)。環境変数が設定されている場合のみ有効化する。
if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(Google);
}

// 開発用ログイン。本番では AUTH_DEV_LOGIN=true を明示しない限り無効。
if (process.env.NODE_ENV !== "production" || process.env.AUTH_DEV_LOGIN === "true") {
  providers.push(
    Credentials({
      id: "dev",
      name: "開発用ログイン",
      credentials: {
        email: { label: "メールアドレス", type: "email" },
        password: { label: "パスワード", type: "password" },
      },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "").trim();
        const password = String(credentials?.password ?? "");
        if (email === "") return null;
        if (password !== (process.env.AUTH_DEV_PASSWORD ?? "dev")) return null;

        const db = await getDb();
        const [row] = await db
          .insert(users)
          .values({ id: crypto.randomUUID(), email, name: email.split("@")[0] })
          .onConflictDoUpdate({ target: users.email, set: { name: email.split("@")[0] } })
          .returning();
        return { id: row.id, email: row.email, name: row.name };
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  trustHost: true,
  providers,
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, user }) {
      // 初回サインイン時に users へ upsert し、DB のユーザー ID をトークンに載せる
      if (user?.email) {
        const db = await getDb();
        const [row] = await db
          .insert(users)
          .values({ id: crypto.randomUUID(), email: user.email, name: user.name ?? null })
          .onConflictDoUpdate({ target: users.email, set: { name: user.name ?? null } })
          .returning();
        token.uid = row.id;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && typeof token.uid === "string") {
        session.user.id = token.uid;
      }
      return session;
    },
  },
});
