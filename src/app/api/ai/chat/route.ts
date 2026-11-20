import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { runWorkChat } from "@/lib/ai/chat";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { assertAiQuota } from "@/lib/ai/quota";
import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";

const HistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(8_000),
});

const Schema = z.object({
  workId: z.uuid(),
  message: z.string().trim().min(1).max(8_000),
  history: z.array(HistoryItemSchema).max(30).optional(),
  providerId: z.uuid().optional(),
  clientText: z.string().optional(),
});

/**
 * 作品コンテキストを渡して会話するための API。
 * 校正・生成・一括整理は画面側で既存の専用 API へ振り分ける。
 * 人物・世界観・年表・設定資料の保存/更新は、AI が返した操作ブロックを
 * runWorkChat が検証してサーバー側で反映する。
 */
export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const plan = await getEffectivePlan(auth.userId);
  if (!(await checkRateLimit(`ai:${auth.userId}`, aiLimits(plan).requestsPerMinute, 60))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "入力が不正です" }, { status: 400 });

  try {
    await assertAiQuota(auth.userId, plan, "text");
    return NextResponse.json(await runWorkChat(auth.userId, parsed.data));
  } catch (e) {
    if (e instanceof ClientCallRequiredError) {
      return NextResponse.json({
        clientCall: true,
        provider: e.data.provider,
        request: {
          system: e.data.system,
          user: e.data.user,
          messages: e.data.messages,
          maxTokens: e.data.maxTokens,
        },
      });
    }
    return errorResponse(e, 502);
  }
}
