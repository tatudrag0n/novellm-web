import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { runGenerate } from "@/lib/ai/generate";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  unitId: z.uuid(),
  instruction: z.string().min(1).max(2000),
  providerId: z.uuid().optional(),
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
    return errorResponse(e, 502);
  }
}
