import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import {
  callTextProvider,
  ClientCallRequiredError,
  isLocalProvider,
  isClientCallProvider,
} from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { TRANSLATE_SYSTEM, translateUser } from "./translate-prompts";

/** 英訳 1 回あたりの最大出力トークン。校正と同じ契約に合わせる。 */
export const TRANSLATE_MAX_TOKENS = 16000;

export interface TranslateOptions {
  /** 認証済みユーザー ID(プロバイダー解決とクォータ計上に使う) */
  userId: string;
  /** BYOK プロバイダーの指定(省略時は既定プロバイダー) */
  providerId?: string;
  /**
   * クライアント実行済みの訳文。
   * クライアント実行プロバイダー / ローカル LLM はサーバーから叩けないため、1 回目は
   * ClientCallRequiredError を投げ、クライアントが取得した結果をここに入れて再送する。
   */
  clientText?: string;
}

/**
 * AI 応答から訳文を取り出す。
 * コードフェンスや全体を囲む引用符は落とす(モデルが飾りを付けた場合の保険)。
 */
export function normalizeTranslation(raw: string): string {
  let text = raw.trim();
  const fence = text.match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/);
  if (fence) text = fence[1].trim();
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
 * 日本語の本文を英語へ翻訳する。
 *
 * 既存の `runProofread`(src/lib/ai/proofread.ts)と同じ契約:
 * - プランからテキストプロバイダーを解決する
 * - 入力はプランの上限文字数で切り詰める
 * - クライアント実行プロバイダー / ローカル LLM はサーバーから到達できないため ClientCallRequiredError を投げ、
 *   クライアント実行結果(`clientText`)を受け取って再開する
 * - それ以外はサーバー側で呼び、利用量を記録する
 *
 * 失敗時は日本語のメッセージを持つ Error を投げる。
 */
export async function translateToEnglish(
  text: string,
  options: TranslateOptions,
): Promise<string> {
  const source = (text ?? "").trim();
  if (source === "") throw new Error("翻訳する本文がありません");

  const plan = await getEffectivePlan(options.userId);
  const provider = await resolveTextProvider(options.userId, plan, options.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const input = source.slice(0, aiLimits(plan).maxInputChars);
  const system = TRANSLATE_SYSTEM;
  const user = translateUser(input);

  // クライアント実行済みの結果があればそれを使う(2 回目のリクエスト)
  if (options.clientText !== undefined && options.clientText.trim() !== "") {
    const translated = normalizeTranslation(options.clientText);
    if (translated === "") throw new Error("英訳の結果が空でした");
    return translated;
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
      maxTokens: TRANSLATE_MAX_TOKENS,
    });
  }

  const result = await callTextProvider({
    provider,
    system,
    user,
    maxTokens: TRANSLATE_MAX_TOKENS,
    reasoningEffort: "low",
  });
  await recordAiUsage(options.userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });

  const translated = normalizeTranslation(result.text);
  if (translated === "") throw new Error("英訳の結果が空でした");
  return translated;
}
