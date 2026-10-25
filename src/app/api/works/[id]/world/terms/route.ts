import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createTerm, listTerms } from "@/lib/world/store";
import { worldTermInputSchema } from "@/lib/world/validate";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ terms: await listTerms(auth.userId, id) });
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
  const parsed = worldTermInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "用語は必須です" }, { status: 400 });
  }
  try {
    const term = await createTerm(auth.userId, id, parsed.data);
    return NextResponse.json({ term });
  } catch (e) {
    return errorResponse(e);
  }
}
