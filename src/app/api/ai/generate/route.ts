import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { runGenerate } from "@/lib/ai/generate";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  unitId: z.uuid(),
  instruction: z.string().min(1).max(2000),
  providerId: z.uuid().optional(),
  clientText: z.string().optional(),
  // 以下は任意。未指定なら従来どおり(続きを書く / 約800文字 / 文脈は本文末尾のみ)
  mode: z.enum(["continue", "scene"]).optional(),
  length: z.enum(["short", "normal", "long"]).optional(),
  useContext: z.boolean().optional(),
});

export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const plan = await getEffectivePlan(auth.userId);
  if (!(await checkRateLimit(`ai:${auth.userId}`, aiLimits(plan).requestsPerMinute, 60))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "指示を入力してください" }, { status: 400 });
  }
  try {
    await assertFeature(auth.userId, "generate");
    await assertAiQuota(auth.userId, plan, "text");
    const result = await runGenerate(auth.userId, parsed.data);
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
