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
import { applyChatActions, extractChatActions, type ChatActionResult } from "./chat-actions";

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
  /** AI が実際に保存・更新した設定の結果。操作が無ければ undefined */
  actions?: ChatActionResult[];
}

export const CHAT_SYSTEM = `あなたは日本語小説の執筆を支える、簡潔で実務的なAIアシスタントです。

ユーザーは作品の本文、人物、世界観、年表、設定資料を管理しています。渡された作品コンテキストと会話履歴の流れを根拠に、設定の整理、執筆方針、内容の確認、アイデア出しを日本語で手伝ってください。

- これまでの会話の文脈（提案した内容や検討中のアイデア）を踏まえて自然に応答する
- 回答は見出しや箇条書きを必要なときだけ使い、すぐ次にできることが分かる形にする
- コンテキストに無い事実を作品の設定として断定しない。不明なら確認する
- 小説本文の執筆や場面の続きを頼まれたら、前置きより本文案を優先する
- 口調は親しみやすく、簡潔にする

# 設定の保存・書き換え
ユーザーが人物・世界観（用語）・年表・設定資料の保存や修正を依頼したときは、返答の最後に操作ブロックを付けます。アプリがこのブロックを読み取り、実際に保存します。

\`\`\`novellm
{"actions":[{"type":"character.update","name":"太郎","fields":{"age":"18歳"}}]}
\`\`\`

使える操作（type と対象名は必須）:
- character.create … name、fields{kana, role, age, appearance, personality, background, aliases[], notes}
- character.update … name（登録済みの名前）、newName（名前を変えるとき）、fields{変更する項目だけ}
- term.create … term、fields{reading, category, description, notes}
- term.update … term（登録済みの用語）、newTerm、fields{変更する項目だけ}
- timeline.create … title、fields{dateLabel, description}
- timeline.update … title（登録済みの見出し）、newTitle、fields{変更する項目だけ}
- setting_document.create … title、body
- setting_document.update … title（登録済みの資料）、newTitle、body（全文を置き換えるときだけ）

守ること:
- 操作ブロックは、ユーザーが保存・変更を依頼したときだけ付ける。提案・相談・雑談のときは付けない
- 対象は作品コンテキストにある名前・用語・見出し・資料タイトルから選ぶ。見つからない項目を update にしない
- 新規は create、既存の修正は update。削除はできないので、削除を頼まれたら手動での操作を案内する
- 値は空にできない（空文字は「変更なし」として無視される）。項目を消したいときも手動操作を案内する
- fields には変更する項目だけを入れる。既存の文章を丸ごと書き換えるのは、ユーザーが明確に望んだときだけ
- 操作は 1 つのブロックにまとめて最大 10 件。ブロックの中は JSON だけにする
- 本文では、何を保存・更新したかを短く日本語で伝える（ブロックの内容をそのまま繰り返さない）`;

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

  const parsed = extractChatActions(text);
  const results =
    parsed.actions.length > 0
      ? await applyChatActions(userId, input.workId, parsed.actions)
      : [];
  if (parsed.invalid > 0) {
    // 形式が合わなかった操作は黙って捨てず、画面に理由を出す
    results.push({
      type: "unknown",
      label: "設定操作",
      ok: false,
      detail: `内容を解釈できませんでした（${parsed.invalid}件）`,
    });
  }
  if (results.length > 0) {
    console.log(
      `[ai] chat actions applied=${results.filter((result) => result.ok).length} failed=${results.filter((result) => !result.ok).length}`,
    );
  }

  const reply =
    parsed.text.trim() ||
    (results.length > 0 ? "設定を更新しました。内容は下の一覧で確認できます。" : text.trim());

  return {
    text: reply,
    provider: provider.label,
    model: provider.model,
    actions: results.length > 0 ? results : undefined,
  };
}
