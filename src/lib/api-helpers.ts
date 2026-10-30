import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";

export async function getUserIdOr401(): Promise<{ userId: string } | { response: NextResponse }> {
  const userId = await getCurrentUserId();
  if (!userId) {
    return { response: NextResponse.json({ error: "ログインが必要です" }, { status: 401 }) };
  }
  return { userId };
}

export function errorResponse(e: unknown, status = 400): NextResponse {
  const err = e as Error & { code?: string };
  if (err.code === "PLAN_REQUIRED") {
    return NextResponse.json({ error: err.message, code: "PLAN_REQUIRED" }, { status: 403 });
  }
  if (err.code === "AI_QUOTA_EXCEEDED") {
    return NextResponse.json(
      { error: err.message, code: "AI_QUOTA_EXCEEDED" },
      { status: 402 },
    );
  }
  if (err.code === "UNAUTHENTICATED") {
    return NextResponse.json({ error: err.message, code: "UNAUTHENTICATED" }, { status: 401 });
  }
  return NextResponse.json({ error: err.message }, { status });
}
