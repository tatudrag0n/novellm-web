import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import {
  deleteUnit,
  setUnitPublishAt,
  setUnitVisibility,
  updateUnitTitle,
} from "@/lib/works/store";

const UpdateUnitSchema = z.object({
  title: z.string().max(200).optional(),
  /** 話ごとの公開状態（一話ずつ公開） */
  visibility: z.enum(["private", "public"]).optional(),
  /** 予約投稿の公開時刻（ISO文字列）。null で即時公開 */
  publishAt: z.string().datetime().nullable().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = UpdateUnitSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  try {
    if (parsed.data.title !== undefined) {
      await updateUnitTitle(auth.userId, id, parsed.data.title);
    }
    if (parsed.data.publishAt !== undefined) {
      await setUnitPublishAt(
        auth.userId,
        id,
        parsed.data.publishAt ? new Date(parsed.data.publishAt) : null,
      );
    }
    let visibility: { visibility: "private" | "public"; publishedAt: string | null } | undefined;
    if (parsed.data.visibility !== undefined) {
      visibility = await setUnitVisibility(auth.userId, id, parsed.data.visibility);
    }
    return NextResponse.json({ ok: true, ...visibility });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    await deleteUnit(auth.userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
