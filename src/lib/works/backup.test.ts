import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { unitDocs, units, users, works } from "@/lib/db/schema";
import {
  BACKUP_VERSION,
  backupFileName,
  buildBackupFile,
  exportAllBackup,
  filterOrphanDocs,
  filterOrphanRevisions,
  importBackup,
  parseBackup,
  recomputeDocStats,
  remapUnitIds,
  sortUnitsParentsFirst,
  summarizeBackup,
  type BackupUnit,
  type BackupWorkBundle,
} from "./backup";

// DB を使うテストは専用の SQLite ファイルで動かす(password.db.test.ts と同じ流儀)
const DB_PATH = `.data/test-backup-${crypto.randomUUID()}.db`;
process.env.SQLITE_PATH = DB_PATH;

const docJson = (text: string): string =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

function unit(id: string, parentId: string | null, sortKey = "10"): BackupUnit {
  return { id, parentId, kind: "episode", title: `話${id}`, sortKey };
}

describe("parseBackup", () => {
  it("version 1 の最小構成を受け取り、省略された配列を空配列で埋める", () => {
    const backup = parseBackup({ version: 1, works: [{ work: { title: "作品A" } }] });
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(typeof backup.exportedAt).toBe("string");
    expect(backup.works).toHaveLength(1);
    expect(backup.works[0]?.work.title).toBe("作品A");
    expect(backup.works[0]?.units).toEqual([]);
    expect(backup.works[0]?.docs).toEqual([]);
    expect(backup.works[0]?.characters).toEqual([]);
  });

  it("未知の version は日本語メッセージで拒否する", () => {
    expect(() => parseBackup({ version: 2, works: [] })).toThrow(/未対応のバックアップ形式/);
  });

  it("works が配列でなければ形式エラーにする", () => {
    expect(() => parseBackup({ version: 1, works: {} })).toThrow(/バックアップの形式が不正/);
    expect(() => parseBackup("not json")).toThrow(/バックアップの形式が不正/);
    expect(() => parseBackup(null)).toThrow(/バックアップの形式が不正/);
  });

  it("同梱されていない親を参照する話はルート扱いにする", () => {
    const backup = parseBackup({
      version: 1,
      works: [{ work: { title: "A" }, units: [unit("u1", "missing")] }],
    });
    expect(backup.works[0]?.units[0]?.parentId).toBeNull();
  });

  it("未知の kind は episode にフォールバックする", () => {
    const backup = parseBackup({
      version: 1,
      works: [
        {
          work: { title: "A" },
          units: [{ id: "u1", kind: "unknown-kind", title: "話", sortKey: "10" }],
        },
      ],
    });
    expect(backup.works[0]?.units[0]?.kind).toBe("episode");
  });

  it("存在しない話を参照する本文は取り込まない", () => {
    const backup = parseBackup({
      version: 1,
      works: [
        {
          work: { title: "A" },
          units: [unit("u1", null)],
          docs: [
            { unitId: "u1", docJson: docJson("本文") },
            { unitId: "ghost", docJson: docJson("迷子") },
          ],
        },
      ],
    });
    expect(backup.works[0]?.docs.map((doc) => doc.unitId)).toEqual(["u1"]);
  });

  it("文字列配列で書かれた aliases を JSON 文字列へ正規化する", () => {
    const backup = parseBackup({
      version: 1,
      works: [
        {
          work: { title: "A" },
          characters: [{ name: "太郎", aliases: ["タロウ", "たろ"] }],
        },
      ],
    });
    expect(backup.works[0]?.characters[0]?.aliases).toBe('["タロウ","たろ"]');
  });
});

describe("sortUnitsParentsFirst", () => {
  it("子が先に並んでいても親を先に並べ替える", () => {
    const sorted = sortUnitsParentsFirst([unit("child", "parent"), unit("parent", null)]);
    expect(sorted.map((u) => u.id)).toEqual(["parent", "child"]);
  });

  it("循環参照でも全件を失わずに返す", () => {
    const sorted = sortUnitsParentsFirst([unit("a", "b"), unit("b", "a")]);
    expect(sorted).toHaveLength(2);
    expect(sorted.map((u) => u.id).sort()).toEqual(["a", "b"]);
  });
});

describe("remapUnitIds", () => {
  it("新しい ID を振り、親子関係を張り替える", () => {
    let seq = 0;
    const { units, idMap } = remapUnitIds([unit("parent", null), unit("child", "parent")], () => `new-${seq++}`);
    expect(units.map((u) => u.newId)).toEqual(["new-0", "new-1"]);
    expect(units[1]?.newParentId).toBe("new-0");
    expect(idMap.get("parent")).toBe("new-0");
    expect(idMap.get("child")).toBe("new-1");
  });

  it("同梱されていない親は null にする", () => {
    const { units } = remapUnitIds([unit("child", "missing")], () => "new-1");
    expect(units[0]?.newParentId).toBeNull();
  });
});

describe("recomputeDocStats", () => {
  it("docJson から平文と文字数を計算し直す", () => {
    const stats = recomputeDocStats({ docJson: docJson("あいうえお"), plainText: "古い", charCount: 999 });
    expect(stats.plainText).toBe("あいうえお");
    expect(stats.charCount).toBe(5);
  });

  it("壊れた docJson は渡された値で補う", () => {
    const stats = recomputeDocStats({ docJson: "{}", plainText: "退避", charCount: 3 });
    expect(stats.plainText).toBe("退避");
    expect(stats.charCount).toBe(3);
  });
});

describe("filterOrphanDocs / filterOrphanRevisions", () => {
  it("ID マップに無い参照を落とす", () => {
    const map = new Map([["u1", "new-u1"]]);
    expect(
      filterOrphanDocs(
        [
          { unitId: "u1", docJson: docJson("A") },
          { unitId: "ghost", docJson: docJson("B") },
        ],
        map,
      ),
    ).toHaveLength(1);
    expect(
      filterOrphanRevisions(
        [
          { unitId: "u1", docJson: docJson("A"), reason: "manual" },
          { unitId: "ghost", docJson: docJson("B"), reason: "manual" },
        ],
        map,
      ),
    ).toHaveLength(1);
  });
});

describe("buildBackupFile / backupFileName / summarizeBackup", () => {
  const bundle: BackupWorkBundle = {
    work: { id: "w1", title: "作品A", author: "作者" },
    units: [unit("u1", null), unit("u2", null)],
    docs: [{ unitId: "u1", docJson: docJson("本文") }],
    revisions: [{ unitId: "u1", docJson: docJson("本文"), reason: "manual" }],
    characters: [
      {
        name: "太郎",
        kana: "",
        aliases: "[]",
        color: null,
        role: "",
        age: "",
        appearance: "",
        personality: "",
        background: "",
        notes: "",
        isActive: 1,
      },
    ],
    worldTerms: [],
    timelinePoints: [],
    expressions: [],
    settingDocuments: [],
  };

  it("version 1 と exportedAt を持つファイルを組み立てる", () => {
    const file = buildBackupFile([bundle], "2026-01-02T03:04:05.000Z");
    expect(file.version).toBe(1);
    expect(file.exportedAt).toBe("2026-01-02T03:04:05.000Z");
    expect(file.works[0]?.work.title).toBe("作品A");
  });

  it("ファイル名は日付入りで安全な文字だけを使う", () => {
    const name = backupFileName(new Date(2026, 0, 2, 3, 4), "作品/危 険:*");
    expect(name).toBe("novellm-backup-作品_危_険_-20260102-0304.json");
    expect(backupFileName(new Date(2026, 0, 2, 3, 4))).toBe("novellm-backup-all-20260102-0304.json");
  });

  it("プレビュー用に件数を集計する", () => {
    expect(summarizeBackup(buildBackupFile([bundle]))).toEqual({
      works: 1,
      units: 2,
      revisions: 1,
      characters: 1,
      worldTerms: 0,
      timelinePoints: 0,
      expressions: 0,
      settingDocuments: 0,
    });
  });
});

describe("ID チャンク分割(D1 のバインドパラメータ上限)", () => {
  // チャンク幅 90 を複数回跨ぐ件数にして、書き出し・復元の両方を通す
  const WORK_COUNT = 250;

  it("250 作品を書き出して復元できる", async () => {
    const db = await getDb();
    const userId = "user-backup-chunk";
    await db.insert(users).values({ id: userId, email: "backup-chunk@example.com" });

    const workRows = Array.from({ length: WORK_COUNT }, (_, i) => ({
      id: `w-${String(i).padStart(3, "0")}`,
      userId,
      title: `作品${i}`,
    }));
    await db.insert(works).values(workRows);

    const unitRows = workRows.map((w, i) => ({
      id: `u-${String(i).padStart(3, "0")}`,
      workId: w.id,
      kind: "episode" as const,
      title: `第${i + 1}話`,
      sortKey: "10",
    }));
    await db.insert(units).values(unitRows);

    await db.insert(unitDocs).values(
      unitRows.map((u, i) => ({
        unitId: u.id,
        docJson: docJson(`本文${i}`),
        plainText: `本文${i}`,
        charCount: 3,
      })),
    );

    const backup = await exportAllBackup(userId);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.works).toHaveLength(WORK_COUNT);
    expect(backup.works.every((bundle) => bundle.units.length === 1)).toBe(true);
    expect(backup.works.every((bundle) => bundle.docs.length === 1)).toBe(true);

    const result = await importBackup(backup, userId, { mode: "new" });
    expect(result.failed).toEqual([]);
    expect(result.imported).toBe(WORK_COUNT);

    const allWorks = await db.select({ id: works.id }).from(works).where(eq(works.userId, userId));
    expect(allWorks).toHaveLength(WORK_COUNT * 2);
    expect(await db.select({ id: units.id }).from(units)).toHaveLength(WORK_COUNT * 2);
    expect(await db.select({ unitId: unitDocs.unitId }).from(unitDocs)).toHaveLength(WORK_COUNT * 2);
  }, 120_000);
});