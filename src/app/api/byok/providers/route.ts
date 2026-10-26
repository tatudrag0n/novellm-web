import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { listProviders, saveProvider } from "@/lib/byok/store";
import { validateProviderInput } from "@/lib/byok/validate";
import type { ProviderKind } from "@/lib/byok/types";

export async function GET(request: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
    }
    const kindParam = new URL(request.url).searchParams.get("kind");
    const kind: ProviderKind | undefined =
      kindParam === "image" ? "image" : kindParam === "text" ? "text" : undefined;
    const providers = await listProviders(userId, kind);
    return NextResponse.json({ providers });
  } catch (e) {
    return NextResponse.json(
      { error: `プロバイダー一覧の取得に失敗しました: ${(e as Error).message}` },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = validateProviderInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
    }
    const provider = await saveProvider(userId, parsed.value);
    return NextResponse.json({ provider });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
