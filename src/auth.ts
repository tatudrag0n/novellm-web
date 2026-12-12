import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { consumeLoginToken } from "@/lib/passkey/server";
import { verifyPasswordLogin } from "@/lib/password";
import { clientIp } from "@/lib/rate-limit";
import { betaTesterFlagForNewUser } from "@/lib/beta";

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
      name: "メールアドレスとパスワード",
      credentials: {
        email: { label: "メールアドレス", type: "email" },
        password: { label: "パスワード", type: "password" },
      },
      async authorize(credentials, request) {
        const email = String(credentials?.email ?? "");
        const password = String(credentials?.password ?? "");
        if (email === "" || password === "") return null;
        const user = await verifyPasswordLogin(email, password, {
          clientIp: clientIp(request),
        });
        if (!user) return null;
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
            // 行が無い場合の自己修復作成も新規登録として扱う。
            // 既存行では onConflictDoUpdate 側で触らないため、保持済みフラグは消えない
            isBetaTester: betaTesterFlagForNewUser(),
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
