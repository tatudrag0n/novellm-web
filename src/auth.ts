import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { consumeLoginToken } from "@/lib/passkey/server";
import { verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/rate-limit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 90 * 24 * 60 * 60 },
  trustHost: true,
  providers: [
    Credentials({
      id: "passkey",
      name: "パスキー",
      credentials: {
        loginToken: { label: "loginToken", type: "text" },
      },
      async authorize(credentials) {
        const token = String(credentials?.loginToken ?? "");
        if (token === "") return null;
        const user = await consumeLoginToken(token);
        if (!user) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
    Credentials({
      id: "password",
      name: "パスワード",
      credentials: {
        email: { label: "email", type: "text" },
        password: { label: "password", type: "password" },
      },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        const password = String(credentials?.password ?? "");
        if (email === "" || password === "") return null;
        if (!(await checkRateLimit(`password-login:${email}`, 10, 300))) {
          return null;
        }
        const db = await getDb();
        const user = (
          await db.select().from(users).where(eq(users.email, email)).limit(1)
        )[0];
        if (!user?.passwordHash) return null;
        if (!(await verifyPassword(password, user.passwordHash))) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id && user.email) {
        const db = await getDb();
        // users 行は登録時(passkey 登録)に作成済み。ここでは id を唯一のキーとして
        // email/name を同期する。以前に id と email がずれた行があっても自己修復できる。
        await db
          .insert(users)
          .values({
            id: user.id,
            email: user.email,
            name: user.name ?? null,
          })
          .onConflictDoUpdate({
            target: users.id,
            set: { email: user.email, name: user.name ?? null },
          });
        token.uid = user.id;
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
