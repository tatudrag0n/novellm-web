import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { runProofread } from "@/lib/ai/proofread";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  unitId: z.uuid(),
  scope: z.enum(["unit", "selection"]).default("unit"),
  selectionText: z.string().max(100_000).optional(),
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
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  try {
    await assertAiQuota(auth.userId, plan, "text");
    const result = await runProofread(auth.userId, parsed.data);
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e, 502);
  }
}
