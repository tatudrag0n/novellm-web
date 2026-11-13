import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { hasPassword } from "@/lib/password";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  return NextResponse.json({ hasPassword: await hasPassword(userId) });
}
