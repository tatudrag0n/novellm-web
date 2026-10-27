import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { generateWorkImage } from "@/lib/ai/image-service";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { assertAiQuota } from "@/lib/ai/quota";

const Schema = z.object({
  workId: z.uuid(),
  kind: z.enum(["cover", "character"]),
  characterId: z.uuid().optional(),
  textProviderId: z.uuid().optional(),
  imageProviderId: z.uuid().optional(),
});

export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  const plan = await getEffectivePlan(auth.userId);
  if (!(await checkRateLimit(`ai:${auth.userId}`, aiLimits(plan).requestsPerMinute, 60))) {
    return rateLimitedResponse();
  }
  try {
    await assertFeature(auth.userId, "image_generation");
    await assertAiQuota(auth.userId, plan, "image");
    const image = await generateWorkImage(auth.userId, parsed.data);
    return NextResponse.json({ image });
  } catch (e) {
    return errorResponse(e, 502);
  }
}
