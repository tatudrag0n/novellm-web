import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getWork } from "@/lib/works/store";
import { listActivityForWork, postActivity } from "@/lib/social/store";

const Schema = z.object({
  body: z.string().min(1).max(2000),
});

/** 作者の近況ノート投稿（自分の作品に紐づける） */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  try {
    const work = await getWork(auth.userId, id);
    if (!work) throw new Error("作品が見つかりません");
    const post = await postActivity(auth.userId, { workId: id, body: parsed.data.body });
    return NextResponse.json({ post });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const work = await getWork(auth.userId, id);
    if (!work) throw new Error("作品が見つかりません");
    return NextResponse.json({ posts: await listActivityForWork(id) });
  } catch (e) {
    return errorResponse(e);
  }
}
