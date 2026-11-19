import { listCharactersForWork } from "@/lib/characters/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getWork, listUnitsForWork } from "@/lib/works/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";
import { getEffectivePlan } from "@/lib/billing/store";
import {
  ClientCallRequiredError,
  callTextProvider,
  isLocalProvider,
  isSarashina,
  sanitizeConversationMessages,
} from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface WorkChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface WorkChatInput {
  workId: string;
  message: string;
  history?: WorkChatMessage[];
  providerId?: string;
  clientText?: string;
}

export interface WorkChatResult {
  text: string;
  provider: string;
  model: string;
}

const CHAT_SYSTEM = `あなたは日本語小説の執筆を支える、簡潔で実務的なAIアシスタントです。

ユーザーは作品の本文、人物、世界観、年表、設定資料を管理しています。渡された作品コンテキストと会話履歴の流れを根拠に、設定の整理、執筆方針、内容の確認、アイデア出しを日本語で手伝ってください。

- これまでの会話の文脈（提案した内容や検討中のアイデア）を踏まえて自然に応答する
- 回答は見出しや箇条書きを必要なときだけ使い、すぐ次にできることが分かる形にする
- コンテキストに無い事実を作品の設定として断定しない。不明なら確認する
- 本文・人物・世界観の保存や書き換えは、この会話では実行できない。実行が必要なときは、ユーザーに「校正して」「設定にまとめて」など明示的な指示を促す
- 小説本文の執筆や場面の続きを頼まれたら、前置きより本文案を優先する
- 口調は親しみやすく、簡潔にする`;

function clip(text: string, max: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length <= max ? normalized : `${normalized.slice(0, Math.max(0, max - 1))}…`;
}

/** 作品内の登録済み情報を会話用にコンパクトに整える */
export async function buildWorkChatContext(userId: string, workId: string): Promise<string> {
  const work = await getWork(userId, workId);
  if (!work) throw new Error("作品が見つかりません");

  // getWork による所有者確認後の workId なので、各一覧を並列で読める。
  const [units, characters, terms, timeline, documents] = await Promise.all([
    listUnitsForWork(workId),
    listCharactersForWork(workId),
    listTermsForWork(workId),
    listTimelineForWork(workId),
    listSettingDocumentsForWork(workId),
  ]);

  const blocks: string[] = [`# 作品\n${work.title}${work.author ? ` / ${work.author}` : ""}`];
  if (units.length > 0) {
    blocks.push(
      `# 話\n${units
        .slice(0, 80)
        .map((unit, index) => `- ${index + 1}. ${unit.title || "(無題)"} (${unit.charCount.toLocaleString()}字)`)
        .join("\n")}`,
    );
  }
  if (characters.length > 0) {
    blocks.push(
      `# 人物\n${characters
        .slice(0, 30)
        .map((character) => {
          const details = [character.role, character.age, character.personality]
            .filter(Boolean)
            .map((value) => clip(value, 120));
          return `- ${character.name}${details.length > 0 ? `: ${details.join(" / ")}` : ""}`;
        })
        .join("\n")}`,
    );
  }
  if (terms.length > 0) {
    blocks.push(
      `# 世界観・用語\n${terms
        .slice(0, 40)
        .map((term) => `- ${term.term}${term.category ? ` (${term.category})` : ""}: ${clip(term.description, 160)}`)
        .join("\n")}`,
    );
  }
  if (timeline.length > 0) {
    blocks.push(
      `# 年表\n${timeline
        .slice(0, 30)
        .map((point) => `- ${point.dateLabel ? `${point.dateLabel}: ` : ""}${point.title}${point.description ? ` — ${clip(point.description, 140)}` : ""}`)
        .join("\n")}`,
    );
  }
  if (documents.length > 0) {
    blocks.push(
      `# 設定資料\n${documents
        .slice(0, 12)
        .map((document) => `- ${document.title}: ${clip(document.body, 420)}`)
        .join("\n")}`,
    );
  }

  // プロンプトを必要以上に大きくしない。作品の基本情報は先頭に残す。
  return blocks.join("\n\n").slice(0, 18_000);
}

export async function runWorkChat(userId: string, input: WorkChatInput): Promise<WorkChatResult> {
  const message = input.message.trim();
  if (message === "") throw new Error("メッセージを入力してください");

  const [plan, context] = await Promise.all([
    getEffectivePlan(userId),
    buildWorkChatContext(userId, input.workId),
  ]);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const system = `${CHAT_SYSTEM}\n\n# 作品コンテキスト\n${context}`;

  const validHistory = (input.history ?? []).filter((h) => h.content.trim().length > 0);
  const conversation = sanitizeConversationMessages([
    ...validHistory,
    { role: "user", content: message },
  ]);

  const historySection = validHistory.length > 0
    ? `# これまでの会話\n${validHistory.map((h) => `${h.role === "user" ? "ユーザー" : "アシスタント"}: ${h.content}`).join("\n\n")}\n\n`
    : "";
  const user = `${context}\n\n${historySection}# ユーザーのメッセージ\n${message}`;

  let text: string;
  if (input.clientText) {
    text = input.clientText;
  } else if (isSarashina(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system,
      user,
      messages: conversation,
      maxTokens: 4000,
    });
  } else {
    const result = await callTextProvider({
      provider,
      system,
      user,
      messages: conversation,
      maxTokens: 4000,
      reasoningEffort: "low",
    });
    text = result.text;
    await recordAiUsage(userId, {
      textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
      costUsd: result.usage?.costUsd,
    });
  }

  return { text: text.trim(), provider: provider.label, model: provider.model };
}
