import { getEffectivePlan } from "@/lib/billing/store";
import { countChars } from "@/lib/docText";
import { applyLocalFormat, detectLocalFormat } from "@/lib/text/format";
import {
  callTextProvider,
  ClientCallRequiredError,
  isLocalProvider,
  isClientCallProvider,
} from "./client";
import { ASSIST_SYSTEM, assistUser } from "./assist-prompts";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

/** 指示編集 1 回あたりの最大出力トークン。校正・英訳と同じ契約に合わせる。 */
export const ASSIST_MAX_TOKENS = 16000;

/** ローカル整形(空行・字下げなど)で扱える本文の上限文字数。AI を使わないので大きめ。 */
export const ASSIST_LOCAL_MAX_CHARS = 200_000;

/** AI に渡せる本文の上限文字数。 */
export const ASSIST_AI_MAX_CHARS = 20_000;

export interface AssistInput {
  /** 編集対象の本文 */
  text: string;
  /** 「空行を整えて」「もっと簡潔に」のような指示 */
  instruction: string;
  /** BYOK プロバイダーの指定(省略時は既定プロバイダー) */
  providerId?: string;
  /**
   * クライアント実行済みの編集結果。
   * クライアント実行プロバイダー / ローカル LLM はサーバーから叩けないため、1 回目は
   * ClientCallRequiredError を投げ、クライアントが取得した結果をここに入れて再送する。
   */
  clientText?: string;
}

export interface AssistResult {
  /** 編集後の本文 */
  text: string;
  /** 本文が変わったかどうか */
  changed: boolean;
  /** ローカル整形(通信なし)で処理した場合 true */
  local?: boolean;
  /** 使ったプロバイダーの表示名(AI 実行時のみ) */
  provider?: string;
  /** 使ったモデル名(AI 実行時のみ) */
  model?: string;
}

/** 「20万文字」のような日本語の上限表記。 */
function manLabel(chars: number): string {
  return chars % 10_000 === 0 ? `${chars / 10_000}万文字` : `${chars}文字`;
}

/**
 * AI 応答から編集後の本文を取り出す。
 *
 * モデルが指示に反して飾りを付けた場合の保険として、
 * - 全体を囲むコードフェンス
 * - 「編集後:」のような先頭のラベル
 * - 全体を囲む引用符
 * を落とす。本文そのものは書き換えない。
 */
export function normalizeAssistText(raw: string): string {
  let text = (raw ?? "").replace(/\r\n?/g, "\n").trim();

  const fence = text.match(/^```[a-zA-Z]*[ \t]*\n([\s\S]*?)\n?```$/);
  if (fence) text = fence[1].trim();

  const label = text.match(
    /^(?:編集後|編集結果|編集版|修正後|修正結果|修正版|整形後|整形結果|結果|出力|本文)[ \t]*[:：][ \t]*\n?/,
  );
  if (label) text = text.slice(label[0].length).trim();

  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' && last === '"') || (first === "“" && last === "”")) {
      text = text.slice(1, -1).trim();
    }
  }
  return text;
}

/**
 * 指示に従って本文を編集する。
 *
 * 流れ:
 * 1. まず `detectLocalFormat` で定型の指示(空行・字下げ・行末空白など)かを判定し、
 *    該当すれば AI を呼ばずに即座に整形して `{ local: true }` を返す。
 * 2. 該当しなければ AI に投げる。既存の `translateToEnglish`(src/lib/ai/translate.ts)と同じ契約:
 *    - プランからテキストプロバイダーを解決する
 *    - クライアント実行プロバイダー / ローカル LLM は `ClientCallRequiredError` を投げ、
 *      クライアント実行結果(`clientText`)を受け取って再開する
 *    - それ以外はサーバー側で呼び、利用量を記録する
 *
 * 失敗時は日本語のメッセージを持つ Error を投げる。
 */
export async function runAssist(userId: string, input: AssistInput): Promise<AssistResult> {
  const source = input.text ?? "";
  const instruction = (input.instruction ?? "").trim();
  if (source.trim() === "") throw new Error("編集する本文がありません");
  if (instruction === "") throw new Error("指示を入力してください");

  // 1. 決定的な整形で足りる指示は AI を呼ばない
  const rule = detectLocalFormat(instruction);
  if (rule) {
    if (countChars(source) > ASSIST_LOCAL_MAX_CHARS) {
      throw new Error(
        `本文が長すぎます(ローカル整形の上限は${manLabel(ASSIST_LOCAL_MAX_CHARS)}です)`,
      );
    }
    const formatted = applyLocalFormat(source, rule);
    return { text: formatted, changed: formatted !== source, local: true };
  }

  // 2. それ以外は AI に投げる
  const target = source.trim();
  if (countChars(target) > ASSIST_AI_MAX_CHARS) {
    throw new Error(
      `AI で編集できるのは${manLabel(ASSIST_AI_MAX_CHARS)}までです。空行・字下げなどの定型整形(${manLabel(ASSIST_LOCAL_MAX_CHARS)}まで)はそのまま使えます`,
    );
  }

  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const system = ASSIST_SYSTEM;
  const user = assistUser(target, instruction);

  // クライアント実行済みの結果があればそれを使う(2 回目のリクエスト)
  if (input.clientText !== undefined && input.clientText.trim() !== "") {
    const edited = normalizeAssistText(input.clientText);
    if (edited === "") throw new Error("AI の編集結果が空でした");
    return {
      text: edited,
      changed: edited !== source,
      provider: provider.label,
      model: provider.model,
    };
  }

  if (isClientCallProvider(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system,
      user,
      maxTokens: ASSIST_MAX_TOKENS,
    });
  }

  const result = await callTextProvider({
    provider,
    system,
    user,
    maxTokens: ASSIST_MAX_TOKENS,
    reasoningEffort: "low",
  });
  await recordAiUsage(userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });

  const edited = normalizeAssistText(result.text);
  if (edited === "") throw new Error("AI の編集結果が空でした");
  return {
    text: edited,
    changed: edited !== source,
    provider: provider.label,
    model: provider.model,
  };
}
