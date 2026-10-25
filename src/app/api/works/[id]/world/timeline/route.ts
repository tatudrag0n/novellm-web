import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createTimelinePoint, listTimeline } from "@/lib/world/store";
import { timelinePointInputSchema } from "@/lib/world/validate";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ timeline: await listTimeline(auth.userId, id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = timelinePointInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "タイトルは必須です" }, { status: 400 });
  }
  try {
    const point = await createTimelinePoint(auth.userId, id, parsed.data);
    return NextResponse.json({ point });
  } catch (e) {
    return errorResponse(e);
  }
}
