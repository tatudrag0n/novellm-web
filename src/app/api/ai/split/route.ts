import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { planBodySplit, AI_SPLIT_MAX_CHARS } from "@/lib/ai/split";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  text: z.string().min(1).max(AI_SPLIT_MAX_CHARS),
  providerId: z.uuid().optional(),
  clientText: z.string().optional(),
  maxCharsPerUnit: z.number().int().min(500).max(20_000).optional(),
});

/** 本文を AI で話単位に分割する */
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
    const result = await planBodySplit(auth.userId, parsed.data);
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
