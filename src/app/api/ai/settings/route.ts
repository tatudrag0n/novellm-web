import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getAiMode, setAiMode } from "@/lib/ai/settings";
import { getAiUsage } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";

export async function GET() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    const [mode, plan, usage] = await Promise.all([
      getAiMode(auth.userId),
      getEffectivePlan(auth.userId),
      getAiUsage(auth.userId),
    ]);
    return NextResponse.json({ mode, plan, usage, limits: aiLimits(plan) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Schema = z.object({ mode: z.enum(["operator", "byok"]) });

export async function PATCH(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  try {
    await setAiMode(auth.userId, parsed.data.mode);
    return NextResponse.json({ ok: true, mode: parsed.data.mode });
  } catch (e) {
    return errorResponse(e);
  }
}
