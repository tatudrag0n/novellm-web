import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { applyDistribution, normalizeDistribution } from "@/lib/ai/distribute";
import { markDocumentDistributed } from "@/lib/settings/store";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

const Schema = z.object({
  workId: z.uuid(),
  documentId: z.uuid().optional(),
  plan: z.unknown(),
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
    await assertFeature(auth.userId, "settings_library");
    // クライアントから返ってきた内容も再検証する
    const plan = normalizeDistribution(parsed.data.plan);
    const counts = await applyDistribution(auth.userId, parsed.data.workId, plan);
    if (parsed.data.documentId) {
      await markDocumentDistributed(auth.userId, parsed.data.documentId);
    }
    return NextResponse.json({ counts });
  } catch (e) {
    return errorResponse(e);
  }
}
