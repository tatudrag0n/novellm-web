import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { ClientCallRequiredError } from "@/lib/ai/client";
import { generateDialogue } from "@/lib/ai/dialogue";
import { assertAiQuota } from "@/lib/ai/quota";
import { aiLimits } from "@/lib/billing/plans";
import { getEffectivePlan } from "@/lib/billing/store";
import {
  appendDialogueLines,
  createDialogueSession,
  getDialogueSession,
  listDialogueSessions,
} from "@/lib/dialogue/store";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  characterIds: z.array(z.uuid()).min(1).max(12),
  situation: z.string().trim().min(1).max(4000),
  turns: z.number().int().min(2).max(30).optional(),
  direction: z.string().trim().max(1000).optional(),
  sessionId: z.uuid().optional(),
  providerId: z.uuid().optional(),
  clientText: z.string().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const sessions = await listDialogueSessions(auth.userId, id);
    return NextResponse.json({ sessions });
  } catch (e) {
    return errorResponse(e, 404);
  }
}

/**
 * 対話を生成する。sessionId があればそのセッションへ追記し、なければ新規セッションを作る。
 * クライアント実行プロバイダー / ローカル LLM の場合は { clientCall: true, ... } を返し、
 * クライアントが実行結果を clientText に入れて再送する（1回目は何も保存しない）。
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const plan = await getEffectivePlan(auth.userId);
  if (!(await checkRateLimit(`ai:${auth.userId}`, aiLimits(plan).requestsPerMinute, 60))) {
    return rateLimitedResponse();
  }
  const { id: workId } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "入力が不正です" }, { status: 400 });

  try {
    await assertAiQuota(auth.userId, plan, "text");
    const body = parsed.data;

    let existingLines: Parameters<typeof generateDialogue>[1]["existingLines"] = undefined;
    let characterIds = body.characterIds;
    let situation = body.situation;
    if (body.sessionId) {
      const session = await getDialogueSession(auth.userId, body.sessionId);
      if (!session || session.workId !== workId) {
        return NextResponse.json({ error: "セッションが見つかりません" }, { status: 404 });
      }
      existingLines = session.lines;
      characterIds = session.characterIds;
      situation = session.situation;
    }

    const result = await generateDialogue(auth.userId, {
      workId,
      characterIds,
      situation,
      existingLines,
      turns: body.turns,
      direction: body.direction,
      providerId: body.providerId,
      clientText: body.clientText,
    });

    const session = body.sessionId
      ? await appendDialogueLines(auth.userId, body.sessionId, result.lines)
      : await createDialogueSession(auth.userId, {
          workId,
          title: situation.split("\n")[0].slice(0, 40) || "対話シミュレーション",
          characterIds,
          situation,
          lines: result.lines,
        });
    return NextResponse.json({
      session,
      addedLines: result.lines,
      provider: result.provider,
      model: result.model,
    });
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
