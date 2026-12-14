import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createWork } from "./store";
import { listPublicWorks, updateWorkPublishing } from "./publishing";
import { WORK_GENRES, normalizeGenre } from "./tags";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-length-type-${crypto.randomUUID()}.db`;

const AUTHOR = "user-lt-author";
const OTHER = "user-lt-other";

async function setup() {
  const db = await getDb();
  await db
    .insert(users)
    .values([
      { id: AUTHOR, email: "lt-author@example.com", name: "作者" },
      { id: OTHER, email: "lt-other@example.com", name: "他人" },
    ])
    .onConflictDoNothing();
}

describe("カテゴリ（ジャンル）", () => {
  it("カクヨムのジャンル12種をそのまま含む", () => {
    const kakuyomu = [
      "異世界ファンタジー",
      "現代ファンタジー",
      "SF",
      "恋愛",
      "ラブコメ",
      "現代ドラマ",
      "ホラー",
      "ミステリー",
      "エッセイ・ノンフィクション",
      "歴史・時代・伝奇",
      "創作論・評論",
      "詩・童話・その他",
    ];
    for (const genre of kakuyomu) {
      expect(WORK_GENRES).toContain(genre);
      expect(normalizeGenre(genre)).toBe(genre);
    }
  });

  it("既存ジャンル値は壊さず、未知の値は落とさない", () => {
    expect(normalizeGenre("歴史・時代")).toBe("歴史・時代");
    expect(normalizeGenre("詩・エッセイ")).toBe("詩・エッセイ");
    expect(normalizeGenre("  独自カテゴリ  ")).toBe("独自カテゴリ");
    expect(normalizeGenre("")).toBe("");
    expect(normalizeGenre(null)).toBe("");
  });
});

describe("長編/短編 (実 DB)", () => {
  it("既定は長編で、公開設定で短編に変更でき explore 絞り込みに効く", async () => {
    await setup();
    const longWork = await createWork(AUTHOR, { title: "長編作品", author: "作者" });
    const shortWork = await createWork(AUTHOR, { title: "短編作品", author: "作者" });
    expect(longWork.lengthType).toBe("long");
    expect(shortWork.lengthType).toBe("long");

    await updateWorkPublishing(AUTHOR, longWork.id, {
      visibility: "public",
      slug: `lt-long-${longWork.id.slice(0, 8)}`,
      genre: "ラブコメ",
    });
    const updated = await updateWorkPublishing(AUTHOR, shortWork.id, {
      visibility: "public",
      slug: `lt-short-${shortWork.id.slice(0, 8)}`,
      genre: "現代ドラマ",
      lengthType: "short",
    });
    expect(updated.lengthType).toBe("short");
    expect(updated.genre).toBe("現代ドラマ");

    const shorts = await listPublicWorks({ lengthType: "short" });
    expect(shorts.map((w) => w.id)).toContain(shortWork.id);
    expect(shorts.map((w) => w.id)).not.toContain(longWork.id);
    expect(shorts.find((w) => w.id === shortWork.id)?.lengthType).toBe("short");

    const longs = await listPublicWorks({ lengthType: "long" });
    expect(longs.map((w) => w.id)).toContain(longWork.id);
    expect(longs.map((w) => w.id)).not.toContain(shortWork.id);

    const byGenre = await listPublicWorks({ genre: "ラブコメ" });
    expect(byGenre.map((w) => w.id)).toContain(longWork.id);
  });

  it("不正な形式は弾き、他人の作品は変更できない", async () => {
    await setup();
    const work = await createWork(AUTHOR, { title: "検証作品", author: "作者" });
    await expect(
      updateWorkPublishing(AUTHOR, work.id, {
        visibility: "private",
        // API の zod を迂回した場合でもデータ層で弾く
        lengthType: "medium" as never,
      }),
    ).rejects.toThrow();
    await expect(
      updateWorkPublishing(OTHER, work.id, { visibility: "private", lengthType: "short" }),
    ).rejects.toThrow();
  });
});
