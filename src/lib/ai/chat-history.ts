import type { ChatActionResult } from "@/lib/ai/chat-actions";
import type { DistributionCounts, DistributionPlan } from "@/lib/ai/distribute";
import type { AiFindingRow } from "@/lib/ai/store";
import type { UnitRow } from "@/lib/works/types";

export type ChatRole = "assistant" | "user";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  findings?: { unit: UnitRow; mode: "proofread" | "consistency"; items: AiFindingRow[] };
  generated?: { unit: UnitRow; text: string };
  settingPlan?: { documentId: string; title: string; plan: DistributionPlan; applied?: DistributionCounts };
  assist?: { unit: UnitRow; text: string; applied?: boolean };
  /** AI が実際に保存・更新した設定（人物・用語・年表・設定資料）の結果 */
  settingsApplied?: ChatActionResult[];
};

export const CHAT_STORAGE_PREFIX = "novellm:chat:";
export const MAX_STORED_CHAT_MESSAGES = 50;

export function getChatStorageKey(workId: string): string {
  return `${CHAT_STORAGE_PREFIX}${workId}`;
}

/** クライアントの localStorage から作品ごとの会話履歴を復元する */
export function loadChatHistory(workId: string): ChatMessage[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getChatStorageKey(workId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const valid: ChatMessage[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.text === "string"
      ) {
        valid.push(item as ChatMessage);
      }
    }
    return valid.length > 0 ? valid.slice(-MAX_STORED_CHAT_MESSAGES) : null;
  } catch {
    return null;
  }
}

/** 作品ごとの会話履歴を localStorage に保存する */
export function saveChatHistory(workId: string, messages: ChatMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    const toSave = messages.slice(-MAX_STORED_CHAT_MESSAGES);
    window.localStorage.setItem(getChatStorageKey(workId), JSON.stringify(toSave));
  } catch {
    // 容量制限や無効化環境では無視
  }
}

/** 作品ごとの会話履歴を localStorage から削除する */
export function clearChatHistory(workId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getChatStorageKey(workId));
  } catch {
    // 無視
  }
}

/** 1つのチャットメッセージを LLM 会話履歴用のテキストへ要約・変換する */
export function formatMessageForHistory(message: ChatMessage): string {
  let content = message.text;
  if (message.findings && message.findings.items.length > 0) {
    const items = message.findings.items
      .slice(0, 5)
      .map((f, i) => `${i + 1}. [${f.kind}] ${f.quoteText}${f.suggestion ? ` → ${f.suggestion}` : ""}: ${f.reason}`)
      .join("\n");
    content += `\n\n【確認候補】\n${items}`;
  }
  if (message.generated?.text) {
    content += `\n\n【生成本文案】\n${message.generated.text.slice(0, 500)}`;
  }
  if (message.assist?.text) {
    content += `\n\n【整文案】\n${message.assist.text.slice(0, 500)}`;
  }
  if (message.settingsApplied && message.settingsApplied.length > 0) {
    const lines = message.settingsApplied
      .map((result) => `・${result.label}${result.ok ? "" : "（失敗）"}`)
      .join("\n");
    content += `\n\n【設定への反映】\n${lines}`;
  }
  if (message.settingPlan) {
    const { characters, worldTerms, timeline, expressions } = message.settingPlan.plan;
    content += `\n\n【設定整理候補】人物 ${characters.length}件、世界観 ${worldTerms.length}件、年表 ${timeline.length}件、表現 ${expressions.length}件`;
  }
  return content;
}

/** LLM API に送信する会話履歴の配列を作成する */
export function buildHistoryPayload(
  messages: ChatMessage[],
  maxItems = 16,
): Array<{ role: "user" | "assistant"; content: string }> {
  return messages
    .filter((m) => m.id !== "welcome" && m.text.trim().length > 0)
    .slice(-maxItems)
    .map((m) => ({
      role: m.role,
      content: formatMessageForHistory(m),
    }));
}
