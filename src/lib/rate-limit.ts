import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

/**
 * 固定ウィンドウの簡易レート制限。
 * D1 の 1 文だけでカウントする(同時実行でも大きくは破綻しない)。
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const db = await getDb();
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - windowSeconds;
  const rows = await db.all<{ count: number }>(sql`
    INSERT INTO rate_limits (key, count, window_start)
    VALUES (${key}, 1, ${now})
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN window_start <= ${cutoff} THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN window_start <= ${cutoff} THEN ${now} ELSE window_start END
    RETURNING count
  `);
  const count = Number((rows as Array<{ count: number }>)[0]?.count ?? 1);
  return count <= limit;
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export function rateLimitedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: "リクエストが多すぎます。少し待ってからお試しください。",
      code: "RATE_LIMITED",
    },
    { status: 429 },
  );
}
