import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { resolveFinding } from "@/lib/ai/store";

const Schema = z.object({
  status: z.enum(["accepted", "rejected"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "status が不正です" }, { status: 400 });
  }
  try {
    const ok = await resolveFinding(auth.userId, id, parsed.data.status);
    if (!ok) return NextResponse.json({ error: "指摘が見つかりません" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
