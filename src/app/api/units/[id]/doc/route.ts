import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getDoc, saveDoc } from "@/lib/works/store";

const SaveDocSchema = z.object({
  docJson: z.string().min(2),
  reason: z.enum(["auto", "manual", "restore", "ai_adopt"]).optional(),
  // 来歴（AI 生成度）判定のヒント: AI 挿入・貼り付けした段落のハッシュ
  hints: z
    .object({
      ai: z.array(z.string().max(16)).max(1000).optional(),
      paste: z.array(z.string().max(16)).max(1000).optional(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const doc = await getDoc(auth.userId, id);
    return NextResponse.json({ doc });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = SaveDocSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "本文データが不正です" }, { status: 400 });
  }
  try {
    const doc = await saveDoc(
      auth.userId,
      id,
      parsed.data.docJson,
      parsed.data.reason ?? "auto",
      parsed.data.hints,
    );
    return NextResponse.json({ doc });
  } catch (e) {
    return errorResponse(e);
  }
}
