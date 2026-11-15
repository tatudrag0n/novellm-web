import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getWorkLayout, saveWorkLayout } from "@/lib/layout/repository";

/**
 * 作品のレイアウト設定(縦書き・字詰め・余白・段組)。
 * 保存先は setting_documents の 1 行(sourceName="__layout__")。
 */

const layoutPayloadSchema = z.record(z.string(), z.unknown());

/** `{ layout: {...} }` 形式と、レイアウト直下の両方を受け付ける */
function unwrapLayoutPayload(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "layout" in raw) {
    return (raw as { layout: unknown }).layout;
  }
  return raw;
}

const INVALID_MESSAGE = "入力が不正です(レイアウト設定)";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ layout: await getWorkLayout(auth.userId, id) });
  } catch (e) {
    // 作品未所有・不存在は 404(backup/route.ts と同じ扱いに揃える)
    if ((e as Error).message === "作品が見つかりません") {
      return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
    }
    return errorResponse(e);
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const payload = unwrapLayoutPayload(await request.json().catch(() => null));
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: INVALID_MESSAGE }, { status: 400 });
  }
  const parsed = layoutPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: INVALID_MESSAGE }, { status: 400 });
  }
  try {
    return NextResponse.json({ layout: await saveWorkLayout(auth.userId, id, parsed.data) });
  } catch (e) {
    return errorResponse(e);
  }
}
