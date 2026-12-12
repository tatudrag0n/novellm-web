import { readFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { betaTesterFlagForNewUser, isBetaTester } from "./beta";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-beta-${crypto.randomUUID()}.db`;

describe("betaTesterFlagForNewUser", () => {
  it("ベータ期間中（既定）は新規登録に 1 を付ける", () => {
    expect(betaTesterFlagForNewUser()).toBe(1);
    expect(betaTesterFlagForNewUser(true)).toBe(1);
  });

  it("ベータ終了後（false）は新規登録に付けない", () => {
    expect(betaTesterFlagForNewUser(false)).toBe(0);
  });
});

describe("isBetaTester", () => {
  it("フラグ 1 のユーザーだけ true になる", async () => {
    const db = await getDb();
    await db.insert(users).values([
      { id: "beta-user", email: "beta@example.com", isBetaTester: 1 },
      { id: "plain-user", email: "plain@example.com", isBetaTester: 0 },
    ]);
    expect(await isBetaTester("beta-user")).toBe(true);
    expect(await isBetaTester("plain-user")).toBe(false);
    expect(await isBetaTester("no-such-user")).toBe(false);
    expect(await isBetaTester(null)).toBe(false);
    expect(await isBetaTester(undefined)).toBe(false);
  });
});

describe("migration 0008", () => {
  it("既存ユーザーを全員ベータテスターへバックフィルする", () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(
      `CREATE TABLE users (
        id text PRIMARY KEY,
        email text NOT NULL UNIQUE,
        name text,
        terms_accepted_at integer,
        ai_mode text NOT NULL DEFAULT 'operator',
        created_at integer NOT NULL DEFAULT (unixepoch())
      );
      INSERT INTO users (id, email) VALUES ('u1', 'u1@example.com'), ('u2', 'u2@example.com');`,
    );
    const migration = readFileSync(
      join(process.cwd(), "migrations/0008_add_beta_tester.sql"),
      "utf8",
    );
    sqlite.exec(migration);
    const rows = sqlite
      .prepare("SELECT id, is_beta_tester FROM users ORDER BY id")
      .all() as Array<{ id: string; is_beta_tester: number }>;
    expect(rows).toEqual([
      { id: "u1", is_beta_tester: 1 },
      { id: "u2", is_beta_tester: 1 },
    ]);
    // マイグレーション後の新規行は既定 0（付与はアプリ側の登録処理が行う）
    sqlite.exec("INSERT INTO users (id, email) VALUES ('u3', 'u3@example.com')");
    const row = sqlite
      .prepare("SELECT is_beta_tester FROM users WHERE id = 'u3'")
      .get() as { is_beta_tester: number };
    expect(row.is_beta_tester).toBe(0);
    sqlite.close();
  });
});
