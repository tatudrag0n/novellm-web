import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createCharacter } from "@/lib/characters/store";
import { createWork } from "@/lib/works/store";
import {
  appendDialogueLines,
  createDialogueSession,
  deleteDialogueSession,
  dialogueToText,
  getDialogueSession,
  listDialogueSessions,
} from "./store";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-dialogue-${crypto.randomUUID()}.db`;

const AUTHOR = "user-dialogue-author";
const OTHER = "user-dialogue-other";

async function setup(): Promise<{ workId: string; charA: string; charB: string }> {
  const db = await getDb();
  await db
    .insert(users)
    .values([
      { id: AUTHOR, email: "dlg-author@example.com", name: "作者" },
      { id: OTHER, email: "dlg-other@example.com", name: "他人" },
    ])
    .onConflictDoNothing();
  const work = await createWork(AUTHOR, { title: "対話テスト作品", author: "作者" });
  const a = await createCharacter(AUTHOR, work.id, { name: "レン", personality: "冷静" });
  const b = await createCharacter(AUTHOR, work.id, { name: "ミオ", personality: "元気" });
  return { workId: work.id, charA: a.id, charB: b.id };
}

describe("dialogue store (実 DB)", () => {
  it("セッションを作成・追記・取得でき、テキスト化できる", async () => {
    const { workId, charA, charB } = await setup();
    const session = await createDialogueSession(AUTHOR, {
      workId,
      title: "酒場の相談",
      characterIds: [charA, charB],
      situation: "酒場で相談",
      lines: [{ speakerId: charA, name: "レン", text: "聞いてくれ" }],
    });
    expect(session.lines).toHaveLength(1);

    const updated = await appendDialogueLines(AUTHOR, session.id, [
      { speakerId: charB, name: "ミオ", text: "なあに？" },
      { speakerId: null, name: "", text: "（扉が開く）" },
    ]);
    expect(updated.lines).toHaveLength(3);
    expect(dialogueToText(updated)).toBe("レン：聞いてくれ\nミオ：なあに？\n（扉が開く）");

    const listed = await listDialogueSessions(AUTHOR, workId);
    expect(listed.map((item) => item.id)).toContain(session.id);
  });

  it("他人のセッションは取得・削除できない", async () => {
    const { workId, charA, charB } = await setup();
    const session = await createDialogueSession(AUTHOR, {
      workId,
      title: "秘密",
      characterIds: [charA, charB],
      situation: "状況",
      lines: [],
    });
    expect(await getDialogueSession(OTHER, session.id)).toBeNull();
    await expect(deleteDialogueSession(OTHER, session.id)).rejects.toThrow();
    await deleteDialogueSession(AUTHOR, session.id);
    expect(await getDialogueSession(AUTHOR, session.id)).toBeNull();
  });

  it("他人の作品にはセッションを作れない", async () => {
    const { workId, charA, charB } = await setup();
    await expect(
      createDialogueSession(OTHER, {
        workId,
        title: "x",
        characterIds: [charA, charB],
        situation: "y",
        lines: [],
      }),
    ).rejects.toThrow();
  });
});
