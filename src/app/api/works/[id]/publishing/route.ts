import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { updateWorkPublishing } from "@/lib/works/publishing";

const Schema = z.object({
  visibility: z.enum(["private", "public"]),
  slug: z.string().max(80).optional(),
  description: z.string().max(2000).optional(),
  showProvenance: z.boolean().optional(),
  genre: z.string().max(50).optional(),
  lengthType: z.enum(["long", "short"]).optional(),
  tags: z.array(z.string().max(30)).max(10).optional(),
  status: z.enum(["serializing", "completed"]).optional(),
});

export async function PUT(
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
    // エディタ専用化（2026-12-24）: 公開機能は廃止。作品は常に非公開（原稿）として保存する
    const work = await updateWorkPublishing(auth.userId, id, { ...parsed.data, visibility: "private" });
    return NextResponse.json({ work });
  } catch (e) {
    return errorResponse(e);
  }
}
