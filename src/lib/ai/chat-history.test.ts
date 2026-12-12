import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildHistoryPayload,
  clearChatHistory,
  formatMessageForHistory,
  getChatStorageKey,
  loadChatHistory,
  saveChatHistory,
  type ChatMessage,
} from "./chat-history";
import type { UnitRow } from "@/lib/works/types";

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(() => store.clear()),
    get length() {
      return store.size;
    },
    key: vi.fn(() => null),
  };
}

describe("chat-history", () => {
  let storage: ReturnType<typeof mockStorage>;

  beforeEach(() => {
    storage = mockStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  it("getChatStorageKey returns prefix with workId", () => {
    expect(getChatStorageKey("work-123")).toBe("novellm:chat:work-123");
  });

  it("saves and loads chat history from localStorage", () => {
    const messages: ChatMessage[] = [
      { id: "1", role: "user", text: "こんにちは" },
      { id: "2", role: "assistant", text: "どうしましたか？" },
    ];
    saveChatHistory("work-1", messages);
    expect(storage.setItem).toHaveBeenCalledWith("novellm:chat:work-1", JSON.stringify(messages));

    const loaded = loadChatHistory("work-1");
    expect(loaded).toEqual(messages);
  });

  it("clears chat history from localStorage", () => {
    saveChatHistory("work-1", [{ id: "1", role: "user", text: "こんにちは" }]);
    clearChatHistory("work-1");
    expect(storage.removeItem).toHaveBeenCalledWith("novellm:chat:work-1");
    expect(loadChatHistory("work-1")).toBeNull();
  });

  it("returns null if json is invalid or not an array", () => {
    storage.getItem.mockReturnValueOnce("invalid json");
    expect(loadChatHistory("work-1")).toBeNull();

    storage.getItem.mockReturnValueOnce(JSON.stringify({ not: "an array" }));
    expect(loadChatHistory("work-1")).toBeNull();
  });

  it("formatMessageForHistory includes finding and generated summaries", () => {
    const mockUnit: UnitRow = {
      id: "u-1",
      parentId: null,
      kind: "episode",
      title: "第1話",
      sortKey: "001",
      charCount: 1000,
      docExists: true,
      visibility: "private" as const,
  publishedAt: null,
  publishAt: null,
      updatedAt: "",
    };

    const message: ChatMessage = {
      id: "m-1",
      role: "assistant",
      text: "校正しました。",
      findings: {
        unit: mockUnit,
        mode: "proofread",
        items: [
          {
            id: "f-1",
            mode: "proofread",
            kind: "誤字",
            quoteText: "違わん",
            suggestion: "違わない",
            reason: "誤字の疑い",
            uncertainty: 0,
            status: "pending",
            createdAt: "",
          },
        ],
      },
      generated: {
        unit: mockUnit,
        text: "生成された本文テキスト",
      },
    };

    const formatted = formatMessageForHistory(message);
    expect(formatted).toContain("校正しました。");
    expect(formatted).toContain("【確認候補】");
    expect(formatted).toContain("[誤字] 違わん → 違わない: 誤字の疑い");
    expect(formatted).toContain("【生成本文案】");
    expect(formatted).toContain("生成された本文テキスト");
  });

  it("buildHistoryPayload filters welcome message and maps to role/content", () => {
    const messages: ChatMessage[] = [
      { id: "welcome", role: "assistant", text: "ようこそ" },
      { id: "1", role: "user", text: "主人公のライバルを考えて" },
      { id: "2", role: "assistant", text: "『氷室蓮』はいかがでしょうか" },
    ];

    const payload = buildHistoryPayload(messages);
    expect(payload).toHaveLength(2);
    expect(payload[0]).toEqual({ role: "user", content: "主人公のライバルを考えて" });
    expect(payload[1]).toEqual({ role: "assistant", content: "『氷室蓮』はいかがでしょうか" });
  });
});
