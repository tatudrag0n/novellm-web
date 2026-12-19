import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userPasswords, users, webauthnCredentials } from "@/lib/db/schema";
import {
  changePassword,
  EMAIL_TAKEN_MESSAGE,
  EmailTakenError,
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
      ageDeclared: true,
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
      ageDeclared: true,
    });
    const db = await getDb();
    const row = (
      await db
        .select({ passwordHash: userPasswords.passwordHash })
        .from(userPasswords)
        .where(eq(userPasswords.userId, registered.id))
        .limit(1)
    )[0];
    expect(row.passwordHash.startsWith("pbkdf2-sha256$100000$")).toBe(true);
    expect(row.passwordHash.includes(PASSWORD)).toBe(false);
  });

  it("誤ったパスワードはログインできない", async () => {
    const email = "wrong-password@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true, ageDeclared: true });
    expect(await verifyPasswordLogin(email, `${PASSWORD}!`)).toBeNull();
  });

  it("年齢申告（18歳以上／保護者同意）がないと登録できない", async () => {
    const message = await messageOf(() =>
      registerWithPassword({
        email: "no-age-declaration@example.com",
        password: PASSWORD,
        acceptedTerms: true,
      }),
    );
    expect(message).toContain("18歳以上");
  });

  it("未登録のメールアドレスはログインできない", async () => {
    expect(await verifyPasswordLogin("unknown@example.com", PASSWORD)).toBeNull();
  });

  it("パスワード設定済みのメールアドレスは再登録できない", async () => {
    const email = "already-registered@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true, ageDeclared: true });
    const message = await messageOf(() =>
      registerWithPassword({ email, password: "another password", acceptedTerms: true, ageDeclared: true }),
    );
    expect(message).toBe(EMAIL_TAKEN_MESSAGE);
  });

  it("パスキー登録済みのメールアドレスはパスワードを後付けできない", async () => {
    const email = "passkey-only@example.com";
    await seedUser("user-passkey-only", email);
    const db = await getDb();
    await db
      .insert(webauthnCredentials)
      .values({ id: "credential-1", userId: "user-passkey-only", publicKey: "public-key" });

    const message = await messageOf(() =>
      registerWithPassword({ email, password: PASSWORD, acceptedTerms: true, ageDeclared: true }),
    );
    expect(message).toBe(EMAIL_TAKEN_MESSAGE);
    expect(await hasPassword("user-passkey-only")).toBe(false);
  });

  it("登録が中断された行(パスキーもパスワードも無い)は再利用できる", async () => {
    const email = "interrupted@example.com";
    await seedUser("user-interrupted", email);
    const registered = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
      ageDeclared: true,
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
      ageDeclared: true,
    });
    expect((await verifyPasswordLogin("  CASE@Example.com ", PASSWORD))?.id).toBe(registered.id);
  });

  it("同じアカウントへの試行が多いと正しいパスワードでもログインできない", async () => {
    const email = "brute-force@example.com";
    await registerWithPassword({ email, password: PASSWORD, acceptedTerms: true, ageDeclared: true });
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

describe("registerWithPassword(ログイン済みセッション)", () => {
  /** パスキーだけを持つ(パスワード未設定の)ユーザーを作る */
  const seedPasskeyUser = async (id: string, email: string): Promise<void> => {
    await seedUser(id, email);
    const db = await getDb();
    await db
      .insert(webauthnCredentials)
      .values({ id: `credential-${id}`, userId: id, publicKey: "public-key" });
  };

  it("セッションのメールアドレスと一致すればパスワードを設定できる(mode: set)", async () => {
    const email = "set-from-session@example.com";
    await seedPasskeyUser("user-set-from-session", email);

    const result = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
      ageDeclared: true,
      session: { id: "user-set-from-session", email },
    });

    expect(result.mode).toBe("set");
    expect(result.id).toBe("user-set-from-session");
    expect(await hasPassword("user-set-from-session")).toBe(true);
    expect((await verifyPasswordLogin(email, PASSWORD))?.id).toBe("user-set-from-session");
  });

  it("大文字小文字や前後の空白が違っても本人とみなす", async () => {
    const email = "session-case@example.com";
    await seedPasskeyUser("user-session-case", email);

    const result = await registerWithPassword({
      email: " Session-Case@Example.com ",
      password: PASSWORD,
      acceptedTerms: true,
      ageDeclared: true,
      session: { id: "user-session-case", email: "session-case@example.com" },
    });

    expect(result.mode).toBe("set");
    expect(result.email).toBe(email);
  });

  it("既にパスワードがあるアカウントでも本人なら上書きできる", async () => {
    const email = "overwrite@example.com";
    const created = await registerWithPassword({
      email,
      password: "old-password-123",
      acceptedTerms: true,
      ageDeclared: true,
    });

    const result = await registerWithPassword({
      email,
      password: PASSWORD,
      acceptedTerms: true,
      ageDeclared: true,
      session: { id: created.id, email },
    });

    expect(result.mode).toBe("set");
    expect(result.id).toBe(created.id);
    expect((await verifyPasswordLogin(email, PASSWORD))?.id).toBe(created.id);
    expect(await verifyPasswordLogin(email, "old-password-123")).toBeNull();
  });

  it("新規作成は mode: create を返す", async () => {
    const result = await registerWithPassword({
      email: "fresh-create@example.com",
      password: PASSWORD,
      acceptedTerms: true,
      ageDeclared: true,
      session: { id: "user-other", email: "somebody-else@example.com" },
    });

    expect(result.mode).toBe("create");
  });

  it("セッションのメールアドレスが一致しない場合は拒否する", async () => {
    const email = "victim@example.com";
    await seedPasskeyUser("user-victim", email);

    const error = await messageOf(async () =>
      registerWithPassword({
        email,
        password: PASSWORD,
        acceptedTerms: true,
      ageDeclared: true,
        session: { id: "user-attacker", email: "attacker@example.com" },
      }),
    );

    expect(error).toBe(EMAIL_TAKEN_MESSAGE);
    expect(await hasPassword("user-victim")).toBe(false);
  });

  it("メールアドレスが同じでもセッションの ID が別ユーザーなら拒否する", async () => {
    const email = "id-mismatch@example.com";
    await seedPasskeyUser("user-id-mismatch", email);
    await seedUser("user-other-id", "other-id@example.com");

    const error = await messageOf(async () =>
      registerWithPassword({
        email,
        password: PASSWORD,
        acceptedTerms: true,
      ageDeclared: true,
        session: { id: "user-other-id", email },
      }),
    );

    expect(error).toBe(EMAIL_TAKEN_MESSAGE);
    expect(await hasPassword("user-id-mismatch")).toBe(false);
  });

  it("セッションが無い既存アカウントは従来どおり拒否する", async () => {
    const email = "no-session@example.com";
    await seedPasskeyUser("user-no-session", email);

    await expect(
      registerWithPassword({ email, password: PASSWORD, acceptedTerms: true, ageDeclared: true }),
    ).rejects.toBeInstanceOf(EmailTakenError);
    expect(await hasPassword("user-no-session")).toBe(false);
  });
});
