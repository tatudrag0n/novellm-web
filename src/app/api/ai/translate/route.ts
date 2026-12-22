import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { translateToEnglish } from "@/lib/ai/translate";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  text: z.string().min(1).max(100_000),
  providerId: z.uuid().optional(),
  clientText: z.string().max(200_000).optional(),
});

/**
 * 選択範囲の英訳。
 * 既存の /api/ai/proofread と同じ認証・レート制限・クォータ・エラー形式に揃える。
 * クライアント実行プロバイダー / ローカル LLM のときは { clientCall: true, ... } を返し、
 * クライアントが実行した結果を clientText として再送する。
 */
export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;

  const plan = await getEffectivePlan(auth.userId);
  if (!(await checkRateLimit(`ai:${auth.userId}`, aiLimits(plan).requestsPerMinute, 60))) {
    return rateLimitedResponse();
  }

  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }

  try {
    await assertAiQuota(auth.userId, plan, "text");
    const text = await translateToEnglish(parsed.data.text, {
      userId: auth.userId,
      providerId: parsed.data.providerId,
      clientText: parsed.data.clientText,
    });
    return NextResponse.json({ text });
  } catch (e) {
    if (e instanceof ClientCallRequiredError) {
      return NextResponse.json({
        clientCall: true,
        provider: e.data.provider,
        request: {
          system: e.data.system,
          user: e.data.user,
          maxTokens: e.data.maxTokens,
        },
      });
    }
    return errorResponse(e, 502);
  }
}
