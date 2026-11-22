import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createCharacter, deleteCharacter, listCharacters } from "@/lib/characters/store";
import { createWork, deleteWork, listWorks } from "@/lib/works/store";
import { createAiBackup, listAiBackups, restoreAiBackup } from "./action-backup";

// DB を使うテストは専用の SQLite ファイルで動かす(backup.test.ts と同じ流儀)
process.env.SQLITE_PATH = `.data/test-ai-backup-${crypto.randomUUID()}.db`;

const USER = "user-ai-backup-test";

async function setupUser(): Promise<void> {
  const db = await getDb();
  await db.insert(users).values({ id: USER, email: "ai-backup@example.com" });
}

describe("action-backup (実 DB)", () => {
  it("削除した人物をバックアップから復元できる", async () => {
    await setupUser();
    const work = await createWork(USER, { title: "復元テスト作品", author: "著者" });
    const character = await createCharacter(USER, work.id, { name: "太郎", role: "主人公" });

    const backup = await createAiBackup(USER, work.id, {
      label: "テスト用バックアップ",
      reason: "manual",
    });
    expect(backup.summary.characters).toBe(1);

    await deleteCharacter(USER, character.id);
    expect(await listCharacters(USER, work.id)).toHaveLength(0);

    const result = await restoreAiBackup(USER, backup.id);
    expect(result.imported).toBe(1);
    expect(result.failed).toEqual([]);
    // 復元前の状態も安全用バックアップとして残る
    expect(result.safetyBackupId).not.toBeNull();

    const restored = await listCharacters(USER, work.id);
    expect(restored).toHaveLength(1);
    expect(restored[0]!.name).toBe("太郎");
    expect(restored[0]!.role).toBe("主人公");

    const backups = await listAiBackups(USER, work.id);
    expect(backups.length).toBeGreaterThanOrEqual(2);
  });

  it("作品ごと削除してもバックアップから新しい作品として復元できる", async () => {
    const work = await createWork(USER, { title: "削除テスト作品" });
    await createCharacter(USER, work.id, { name: "花子" });
    const backup = await createAiBackup(USER, work.id, {
      label: "作品削除前",
      reason: "auto",
    });

    await deleteWork(USER, work.id);
    expect((await listWorks(USER)).some((w) => w.id === work.id)).toBe(false);

    const result = await restoreAiBackup(USER, backup.id);
    expect(result.imported).toBe(1);
    expect(result.workId).not.toBeNull();
    expect(result.workId).not.toBe(work.id);

    const restoredCharacters = await listCharacters(USER, result.workId!);
    expect(restoredCharacters.map((c) => c.name)).toContain("花子");
  });

  it("他人のバックアップは復元できない", async () => {
    const work = await createWork(USER, { title: "所有権テスト作品" });
    const backup = await createAiBackup(USER, work.id, { label: "x", reason: "manual" });
    await expect(restoreAiBackup("another-user", backup.id)).rejects.toThrow(
      "バックアップが見つかりません",
    );
  });
});
