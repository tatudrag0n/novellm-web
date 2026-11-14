import { describe, expect, it } from "vitest";
import {
  EMAIL_TAKEN_MESSAGE,
  EmailTakenError,
  hashPassword,
  validatePassword,
  verifyPassword,
} from "./password";

const PASSWORD = "novel-writing-password";

describe("hashPassword", () => {
  it("pbkdf2-sha256$210000$<salt>$<hash> 形式で保存する", async () => {
    const stored = await hashPassword(PASSWORD);
    const parts = stored.split("$");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("pbkdf2-sha256");
    expect(parts[1]).toBe("210000");
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[3]).toMatch(/^[A-Za-z0-9_-]+$/);
    // ソルト 16 bytes / 導出鍵 32 bytes の base64url
    expect(parts[2].length).toBe(22);
    expect(parts[3].length).toBe(43);
  });

  it("保存値に平文が含まれない", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored.includes(PASSWORD)).toBe(false);
  });

  it("ソルトが毎回変わる", async () => {
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);
    expect(first).not.toBe(second);
    expect(first.split("$")[2]).not.toBe(second.split("$")[2]);
  });
});

describe("verifyPassword", () => {
  it("正しいパスワードなら true", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword(PASSWORD, stored)).toBe(true);
  });

  it("誤ったパスワードなら false", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword(`${PASSWORD}!`, stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("不正な保存形式は false", async () => {
    const invalid = [
      "",
      "plaintext",
      "pbkdf2-sha256$210000$onlythree",
      "pbkdf2-sha256$210000$$",
      "pbkdf2-sha256$210000$abc$def",
      "pbkdf2-sha256$abc$c2FsdA$aGFzaA",
      "pbkdf2-sha256$0$c2FsdA$aGFzaA",
      "sha256$210000$c2FsdA$aGFzaA",
      "pbkdf2-sha256$210000$!!!!$????",
    ];
    for (const stored of invalid) {
      expect(await verifyPassword(PASSWORD, stored)).toBe(false);
    }
  });
});

describe("validatePassword", () => {
  const message = (fn: () => void): string => {
    try {
      fn();
    } catch (e) {
      return (e as Error).message;
    }
    return "";
  };

  it("8文字未満は弾く", () => {
    expect(message(() => validatePassword("short7!"))).toBe(
      "パスワードは8文字以上で入力してください",
    );
  });

  it("128文字より長い場合は弾く", () => {
    expect(message(() => validatePassword("a".repeat(129)))).toBe(
      "パスワードは128文字以内で入力してください",
    );
  });

  it("UTF-8 で 200 bytes を超える場合は弾く", () => {
    expect(message(() => validatePassword("あ".repeat(100)))).toBe("パスワードが長すぎます");
  });

  it("空文字と空白のみは弾く", () => {
    expect(message(() => validatePassword(""))).toBe("パスワードを入力してください");
    expect(message(() => validatePassword("        "))).toBe(
      "パスワードに空白以外の文字を含めてください",
    );
  });

  it("メールアドレスと同じ場合は弾く", () => {
    expect(message(() => validatePassword("user@example.com", "User@Example.com "))).toBe(
      "パスワードはメールアドレスと同じにできません",
    );
  });

  it("条件を満たせば通る", () => {
    expect(message(() => validatePassword(PASSWORD, "user@example.com"))).toBe("");
  });
});

describe("EmailTakenError", () => {
  it("code は EMAIL_TAKEN で、次に取る行動が分かるメッセージを持つ", () => {
    const error = new EmailTakenError();
    expect(error.code).toBe("EMAIL_TAKEN");
    expect(error.message).toBe(EMAIL_TAKEN_MESSAGE);
    expect(error.message).toContain("設定 › セキュリティ");
  });
});
