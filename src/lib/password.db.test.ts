import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userPasswords, users, webauthnCredentials } from "@/lib/db/schema";
import {
  changePassword,
  hasPassword,
  registerWithPassword,
  verifyPasswordLogin,
} from "./password";

// テストごとに新しい SQLite ファイルを使う(スキーマ変更の影響を受けない)
const DB_PATH = `.data/test-password-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;

const PASSWORD = "correct horse battery";

const messageOf = async (fn: () => Promise<unknown>): Promise<string> => {
  try {
    await fn();
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};

const seedUser = async (id: string, email: string): Promise<void> => {
  const db = await getDb();
  await db.insert(users).values({ id, email });
};

describe("registerWithPassword / verifyPasswordLogin", () => {
  it("登録したメールとパスワードでログインできる", async () => {
    const email = "register-ok@example.com";
    const registered = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
    });
    const login = await verifyPasswordLogin(email, PASSWORD);
    expect(login?.id).toBe(registered.id);
    expect(login?.email).toBe(email);
    expect(await hasPassword(registered.id)).toBe(true);
  });

  it("パスワードは平文で保存しない", async () => {
    const email = "no-plaintext@example.com";
    const registered = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
    });
    const db = await getDb();
    const row = (
      await db
        .select({ passwordHash: userPasswords.passwordHash })
        .from(userPasswords)
        .where(eq(userPasswords.userId, registered.id))
        .limit(1)
    )[0];
    expect(row.passwordHash.startsWith("pbkdf2-sha256$210000$")).toBe(true);
    expect(row.passwordHash.includes(PASSWORD)).toBe(false);
  });

  it("誤ったパスワードはログインできない", async () => {
    const email = "wrong-password@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true });
    expect(await verifyPasswordLogin(email, `${PASSWORD}!`)).toBeNull();
  });

  it("未登録のメールアドレスはログインできない", async () => {
    expect(await verifyPasswordLogin("unknown@example.com", PASSWORD)).toBeNull();
  });

  it("パスワード設定済みのメールアドレスは再登録できない", async () => {
    const email = "already-registered@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true });
    const message = await messageOf(() =>
      registerWithPassword({ email, password: "another password", acceptedTerms: true }),
    );
    expect(message).toBe("このメールアドレスは既に登録されています。ログインしてください。");
  });

  it("パスキー登録済みのメールアドレスはパスワードを後付けできない", async () => {
    const email = "passkey-only@example.com";
    await seedUser("user-passkey-only", email);
    const db = await getDb();
    await db
      .insert(webauthnCredentials)
      .values({ id: "credential-1", userId: "user-passkey-only", publicKey: "public-key" });

    const message = await messageOf(() =>
      registerWithPassword({ email, password: PASSWORD, acceptedTerms: true }),
    );
    expect(message).toBe("このメールアドレスは既に登録されています。ログインしてください。");
    expect(await hasPassword("user-passkey-only")).toBe(false);
  });

  it("登録が中断された行(パスキーもパスワードも無い)は再利用できる", async () => {
    const email = "interrupted@example.com";
    await seedUser("user-interrupted", email);
    const registered = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
    });
    expect(registered.id).toBe("user-interrupted");
    expect((await verifyPasswordLogin(email, PASSWORD))?.id).toBe("user-interrupted");
  });

  it("大文字小文字や前後の空白が違っても同じユーザーとして扱う", async () => {
    const email = "case@example.com";
    const registered = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
    });
    expect((await verifyPasswordLogin("  CASE@Example.com ", PASSWORD))?.id).toBe(registered.id);
  });

  it("同じアカウントへの試行が多いと正しいパスワードでもログインできない", async () => {
    const email = "brute-force@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true });
    for (let i = 0; i < 10; i++) {
      expect(await verifyPasswordLogin(email, `wrong-${i}`)).toBeNull();
    }
    expect(await verifyPasswordLogin(email, PASSWORD)).toBeNull();
  });
});

describe("changePassword", () => {
  it("パスワード未設定なら現在のパスワード無しで設定できる", async () => {
    await seedUser("user-set", "set@example.com");
    await changePassword("user-set", { newPassword: PASSWORD });
    expect((await verifyPasswordLogin("set@example.com", PASSWORD))?.id).toBe("user-set");
  });

  it("設定済みなら現在のパスワードが必須", async () => {
    await seedUser("user-change", "change@example.com");
    await changePassword("user-change", { newPassword: PASSWORD });

    expect(
      await messageOf(() => changePassword("user-change", { newPassword: "next password" })),
    ).toBe("現在のパスワードを入力してください");
    expect(
      await messageOf(() =>
        changePassword("user-change", { currentPassword: "wrong one", newPassword: "next password" }),
      ),
    ).toBe("現在のパスワードが正しくありません");
  });

  it("現在のパスワードが合えば他のユーザーには影響しない", async () => {
    await seedUser("user-owner", "owner@example.com");
    await seedUser("user-other", "other@example.com");
    await changePassword("user-owner", { newPassword: PASSWORD });
    await changePassword("user-other", { newPassword: "other password" });

    await changePassword("user-owner", {
      currentPassword: PASSWORD,
      newPassword: "changed password",
    });

    expect(await verifyPasswordLogin("owner@example.com", "changed password")).not.toBeNull();
    expect(await verifyPasswordLogin("other@example.com", "other password")).not.toBeNull();
    expect(await verifyPasswordLogin("other@example.com", "changed password")).toBeNull();
  });

  it("存在しないユーザーは変更できない", async () => {
    expect(await messageOf(() => changePassword("no-such-user", { newPassword: PASSWORD }))).toBe(
      "ユーザーが見つかりません",
    );
  });
});
