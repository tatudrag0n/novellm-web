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
  return NextResponse.json({ error: (e as Error).message }, { status });
}
