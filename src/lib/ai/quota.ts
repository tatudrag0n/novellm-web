import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { aiUsage } from "@/lib/db/schema";
import { aiLimits, type PlanId } from "@/lib/billing/plans";
import { getDefaultImageProviderWithKey, getDefaultProviderWithKey } from "@/lib/byok/store";
import { getAiMode } from "./settings";

export class AiQuotaError extends Error {
  code = "AI_QUOTA_EXCEEDED";

  constructor(message: string) {
    super(message);
    this.name = "AiQuotaError";
  }
}

/** JST の YYYY-MM(月初にリセット) */
export function currentPeriod(now = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface AiUsageSummary {
  textTokens: number;
  imageCount: number;
  costUsd: number;
  requestCount: number;
}

export async function getAiUsage(userId: string): Promise<AiUsageSummary> {
  const db = await getDb();
  const period = currentPeriod();
  const row = (
    await db
      .select()
      .from(aiUsage)
      .where(and(eq(aiUsage.userId, userId), eq(aiUsage.period, period)))
      .limit(1)
  )[0];
  if (!row) return { textTokens: 0, imageCount: 0, costUsd: 0, requestCount: 0 };
  return {
    textTokens: row.textTokens,
    imageCount: row.imageCount,
    costUsd: row.costUsd,
    requestCount: row.requestCount,
  };
}

export async function assertAiQuota(
  userId: string,
  plan: PlanId,
  kind: "text" | "image",
): Promise<void> {
  // BYOK に切り替えていて自分のキーがある場合は、運営 AI の月次枠を使わない
  if ((await getAiMode(userId)) === "byok") {
    const own =
      kind === "image"
        ? await getDefaultImageProviderWithKey(userId)
        : await getDefaultProviderWithKey(userId);
    if (own) return;
  }
  const limits = aiLimits(plan);
  const usage = await getAiUsage(userId);

  // Free プランでは運営 AI を提供しない(BYOK のみ)
  if (plan === "free" && (await getAiMode(userId)) !== "byok") {
    throw new AiQuotaError("Free プランでは運営 AI は利用できません。AI 設定で BYOK を設定してください。");
  }

  if (kind === "image") {
    if (limits.imagesPerMonth <= 0) {
      throw new AiQuotaError("画像生成は Heavy プラン以上で利用できます");
    }
    if (usage.imageCount >= limits.imagesPerMonth) {
      throw new AiQuotaError(
        `今月の画像生成上限(${limits.imagesPerMonth} 枚)に達しました。来月リセットされます。`,
      );
    }
    return;
  }
  if (usage.textTokens >= limits.textTokensPerMonth) {
    throw new AiQuotaError(
      `今月の AI 利用上限(${limits.textTokensPerMonth.toLocaleString()} トークン)に達しました。来月リセットされます。`,
    );
  }
}

export async function recordAiUsage(
  userId: string,
  usage: { textTokens?: number; images?: number; costUsd?: number },
): Promise<void> {
  const db = await getDb();
  const period = currentPeriod();
  const textTokens = Math.max(0, Math.round(usage.textTokens ?? 0));
  const images = Math.max(0, Math.round(usage.images ?? 0));
  const costUsd = Math.max(0, usage.costUsd ?? 0);
  await db
    .insert(aiUsage)
    .values({
      userId,
      period,
      textTokens,
      imageCount: images,
      costUsd,
      requestCount: 1,
    })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.period],
      set: {
        textTokens: sql`${aiUsage.textTokens} + ${textTokens}`,
        imageCount: sql`${aiUsage.imageCount} + ${images}`,
        costUsd: sql`${aiUsage.costUsd} + ${costUsd}`,
        requestCount: sql`${aiUsage.requestCount} + 1`,
        updatedAt: new Date(),
      },
    });
}
