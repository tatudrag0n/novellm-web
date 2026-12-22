import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { ASSIST_LOCAL_MAX_CHARS, runAssist } from "@/lib/ai/assist";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  text: z.string().min(1).max(ASSIST_LOCAL_MAX_CHARS),
  instruction: z.string().min(1).max(2000),
  providerId: z.uuid().optional(),
  clientText: z.string().optional(),
});

/**
 * 指示編集。
 *
 * body: { text, instruction, providerId?, clientText? }
 * 200:  { text, changed, local?, provider?, model? }
 * 200:  { clientCall: true, provider, request } … クライアント実行プロバイダー / ローカル LLM の場合
 * 400:  { error: "入力が不正です" }
 * 401/402/403: errorResponse の共通形式
 * 502:  { error: "<日本語メッセージ>" }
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
    await assertFeature(auth.userId, "settings_library");
    await assertAiQuota(auth.userId, plan, "text");
    const result = await runAssist(auth.userId, parsed.data);
    return NextResponse.json(result);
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
