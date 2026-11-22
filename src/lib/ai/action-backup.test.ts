import { describe, expect, it } from "vitest";
import { MAX_BACKUPS_PER_WORK, selectBackupsToPrune } from "./action-backup";

describe("selectBackupsToPrune", () => {
  it("上限以下なら何も消さない", () => {
    const rows = [{ createdAt: "2026-01-01T00:00:00.000Z" }];
    expect(selectBackupsToPrune(rows)).toEqual([]);
  });

  it("上限を超えた分だけ古い順に返す", () => {
    const rows = Array.from({ length: MAX_BACKUPS_PER_WORK + 3 }, (_, i) => ({
      createdAt: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`,
    }));
    const stale = selectBackupsToPrune(rows);
    expect(stale).toHaveLength(3);
    expect(stale[0]!.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("並び順がバラバラでも日時の古いものから返す", () => {
    const rows = [
      { createdAt: "2026-03-01T00:00:00.000Z" },
      { createdAt: "2026-01-01T00:00:00.000Z" },
      { createdAt: "2026-02-01T00:00:00.000Z" },
    ];
    expect(selectBackupsToPrune(rows, 2).map((r) => r.createdAt)).toEqual([
      "2026-01-01T00:00:00.000Z",
    ]);
  });
});
