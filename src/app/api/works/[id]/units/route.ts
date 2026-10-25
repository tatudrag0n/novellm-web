import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createUnit, listUnits } from "@/lib/works/store";

const CreateUnitSchema = z.object({
  kind: z.enum(["volume", "chapter", "episode", "scene"]).default("episode"),
  title: z.string().max(200).optional(),
  parentId: z.uuid().nullable().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ units: await listUnits(auth.userId, id) });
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
  const parsed = CreateUnitSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  try {
    const unit = await createUnit(auth.userId, id, parsed.data);
    return NextResponse.json({ unit });
  } catch (e) {
    return errorResponse(e);
  }
}
