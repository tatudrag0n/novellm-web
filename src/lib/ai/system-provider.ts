import { getDefaultImageProviderWithKey, getDefaultProviderWithKey } from "@/lib/byok/store";
import type { ProviderProtocol, ProviderWithKey } from "@/lib/byok/types";
import type { PlanId } from "@/lib/billing/plans";
import { getAiMode } from "./settings";

type SystemKind = "free_text" | "text" | "image";

const DEFAULT_PROTOCOL: Record<SystemKind, ProviderProtocol> = {
  free_text: "openai_chat",
  text: "openai_chat",
  image: "openrouter_images",
};

/**
 * 運営 AI のプロバイダーを環境変数から作る。
 * - AI_FREE_*  … Free プラン用(別プロバイダ / 無料モデル)
 * - AI_TEXT_*  … Light 以上のテキスト用
 * - AI_IMAGE_* … Heavy 以上の画像用
 */
export function systemProvider(kind: SystemKind): ProviderWithKey | null {
  const prefix = kind === "free_text" ? "AI_FREE" : kind === "text" ? "AI_TEXT" : "AI_IMAGE";
  const baseUrl = process.env[`${prefix}_BASE_URL`];
  const apiKey = process.env[`${prefix}_API_KEY`];
  const model = process.env[`${prefix}_MODEL`];
  if (!baseUrl || !apiKey || !model) return null;
  const rawProtocol = process.env[`${prefix}_PROTOCOL`];
  const protocol =
    rawProtocol === "anthropic_messages" ||
    rawProtocol === "openai_responses" ||
    rawProtocol === "openai_images" ||
    rawProtocol === "openrouter_images"
      ? rawProtocol
      : DEFAULT_PROTOCOL[kind];
  return {
    id: `system-${kind}`,
    provider: "system",
    label:
      kind === "free_text"
        ? "運営 AI(無料枠)"
        : kind === "text"
          ? "運営 AI"
          : "運営 AI(画像)",
    baseUrl,
    model,
    protocol,
    kind: kind === "image" ? "image" : "text",
    keyMask: "system",
    updatedAt: new Date().toISOString(),
    apiKey,
  };
}

/**
 * テキスト AI のプロバイダーを決める。
 * 運営 AI が未設定の場合は、既存の BYOK にフォールバックする。
 */
export async function resolveTextProvider(
  userId: string,
  plan: PlanId,
  providerId?: string,
): Promise<ProviderWithKey | null> {
  const mode = await getAiMode(userId);
  if (mode === "byok") {
    const own = await getDefaultProviderWithKey(userId, providerId, "text");
    if (own) return own;
  }
  // Free は無料枠プロバイダー固定(未設定なら BYOK にフォールバック)
  if (plan === "free") {
    return systemProvider("free_text") ?? (await getDefaultProviderWithKey(userId, providerId, "text"));
  }
  return systemProvider("text") ?? (await getDefaultProviderWithKey(userId, providerId, "text"));
}

export async function resolveImageProvider(
  userId: string,
  providerId?: string,
): Promise<ProviderWithKey | null> {
  const mode = await getAiMode(userId);
  if (mode === "byok") {
    const own = await getDefaultImageProviderWithKey(userId, providerId);
    if (own) return own;
  }
  return systemProvider("image") ?? (await getDefaultImageProviderWithKey(userId, providerId));
}
