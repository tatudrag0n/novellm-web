import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createWork } from "@/lib/works/store";
import type { ChatMessage } from "@/lib/ai/chat-history";
import { deleteChatHistory, getChatHistory, saveChatHistoryToDb } from "./history-store";

// DB を使うテストは専用の SQLite ファイルで動かす
process.env.SQLITE_PATH = `.data/test-chat-history-${crypto.randomUUID()}.db`;

const AUTHOR = "user-chat-author";
const OTHER = "user-chat-other";

async function setup(): Promise<{ workId: string }> {
  const db = await getDb();
  await db
    .insert(users)
    .values([
      { id: AUTHOR, email: "chat-author@example.com", name: "作者" },
      { id: OTHER, email: "chat-other@example.com", name: "他人" },
    ])
    .onConflictDoNothing();
  const work = await createWork(AUTHOR, { title: "履歴テスト作品", author: "作者" });
  return { workId: work.id };
}

const MESSAGES: ChatMessage[] = [
  { id: "welcome", role: "assistant", text: "ようこそ" },
  { id: "1", role: "user", text: "主人公の設定を相談したい" },
  { id: "2", role: "assistant", text: "どうぞ" },
];

describe("chat history store (実 DB)", () => {
  it("保存して読み戻せる。再保存で上書きされる", async () => {
    const { workId } = await setup();
    expect(await getChatHistory(AUTHOR, workId)).toEqual([]);

    await saveChatHistoryToDb(AUTHOR, workId, MESSAGES);
    expect(await getChatHistory(AUTHOR, workId)).toEqual(MESSAGES);

    const next: ChatMessage[] = [...MESSAGES, { id: "3", role: "user", text: "続き" }];
    await saveChatHistoryToDb(AUTHOR, workId, next);
    expect(await getChatHistory(AUTHOR, workId)).toEqual(next);
  });

  it("消去すると空になる", async () => {
    const { workId } = await setup();
    await saveChatHistoryToDb(AUTHOR, workId, MESSAGES);
    await deleteChatHistory(AUTHOR, workId);
    expect(await getChatHistory(AUTHOR, workId)).toEqual([]);
  });

  it("他人の作品の履歴は読めない・書けない・消せない", async () => {
    const { workId } = await setup();
    await saveChatHistoryToDb(AUTHOR, workId, MESSAGES);
    await expect(getChatHistory(OTHER, workId)).rejects.toThrow();
    await expect(saveChatHistoryToDb(OTHER, workId, [])).rejects.toThrow();
    await expect(deleteChatHistory(OTHER, workId)).rejects.toThrow();
    // 本人の履歴は無事
    expect(await getChatHistory(AUTHOR, workId)).toEqual(MESSAGES);
  });

  it("不正なメッセージは落として保存する", async () => {
    const { workId } = await setup();
    const saved = await saveChatHistoryToDb(AUTHOR, workId, [
      { id: "1", role: "user", text: "ok" },
      { id: "2", role: "system", text: "ng" },
      { id: 3, role: "user", text: "ng" },
    ] as unknown as ChatMessage[]);
    expect(saved).toEqual([{ id: "1", role: "user", text: "ok" }]);
  });
});
