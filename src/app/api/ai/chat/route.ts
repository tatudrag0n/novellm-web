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
 *
 * レスポンスは NDJSON ストリーミング。生成には数十秒かかることがあり、
 * その間 1 バイトも返さないと iOS WebKit の fetch が接続を切断して
 * "Load failed" になるため、即座に開始してハートビートを送り続け、
 * 最後に結果を 1 行で返す。認証・レート制限・バリデーション・クォータなど
 * 生成開始前に確定できるエラーは従来通り HTTP ステータスで返す。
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
  } catch (e) {
    return errorResponse(e, 502);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          // クライアントが切断済みなら送れないだけでよい
        }
      };
      send({ type: "ping" });
      const heartbeat = setInterval(() => send({ type: "ping" }), 10_000);
      void (async () => {
        try {
          const result = await runWorkChat(auth.userId, parsed.data);
          send({ type: "result", ...result });
        } catch (e) {
          if (e instanceof ClientCallRequiredError) {
            send({
              clientCall: true,
              provider: e.data.provider,
              request: {
                system: e.data.system,
                user: e.data.user,
                messages: e.data.messages,
                maxTokens: e.data.maxTokens,
              },
            });
          } else {
            const err = e as Error & { code?: string };
            send({
              type: "error",
              error: err.message,
              ...(err.code ? { code: err.code } : {}),
            });
          }
        } finally {
          clearInterval(heartbeat);
          try {
            controller.close();
          } catch {
            // 切断済みなら閉じられないだけでよい
          }
        }
      })();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
