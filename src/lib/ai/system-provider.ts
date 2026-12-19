import { getDefaultImageProviderWithKey, getDefaultProviderWithKey } from "@/lib/byok/store";
import type { ProviderProtocol, ProviderWithKey } from "@/lib/byok/types";
import type { PlanId } from "@/lib/billing/plans";
import { getAiMode } from "./settings";
import { systemAiEnabled } from "@/lib/features";

type SystemKind = "text" | "image";

const DEFAULT_PROTOCOL: Record<SystemKind, ProviderProtocol> = {
  text: "openai_chat",
  image: "openrouter_images",
};

/**
 * 運営 AI のプロバイダーを環境変数から作る。
 * - AI_TEXT_*  … Light 以上のテキスト用
 * - AI_IMAGE_* … Heavy 以上の画像用
 */
export function systemProvider(kind: SystemKind): ProviderWithKey | null {
  // ベータ期間中は運営 AI を提供しない(fail-closed)。
  // AI_TEXT_* / AI_IMAGE_* が設定されていても、明示フラグがなければ使わない。
  if (!systemAiEnabled()) return null;
  const prefix = kind === "text" ? "AI_TEXT" : "AI_IMAGE";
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
    label: kind === "text" ? "運営 AI" : "運営 AI(画像)",
    baseUrl,
    model,
    protocol,
    kind,
    keyMask: "system",
    updatedAt: new Date().toISOString(),
    apiKey,
  };
}

/**
 * テキスト AI のプロバイダーを決める。
 * 運営 AI が未設定の場合は、既存の BYOK にフォールバックする。
 * Free プランでは運営 AI を使わず BYOK のみ。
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
  if (plan === "free") {
    return await getDefaultProviderWithKey(userId, providerId, "text");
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
