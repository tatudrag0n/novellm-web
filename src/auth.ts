import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { consumeLoginToken } from "@/lib/passkey/server";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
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
  ],
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.email) {
        const db = await getDb();
        const [row] = await db
          .insert(users)
          .values({
            id: user.id ?? crypto.randomUUID(),
            email: user.email,
            name: user.name ?? null,
          })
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
