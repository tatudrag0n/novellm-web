import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createExpression, listExpressions } from "@/lib/expressions/store";
import { expressionInputSchema, expressionListQuerySchema } from "@/lib/expressions/validate";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const url = new URL(request.url);
  const parsed = expressionListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    type: url.searchParams.get("type") ?? undefined,
    intensityMin: url.searchParams.get("intensityMin") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "検索条件が不正です" }, { status: 400 });
  }
  try {
    return NextResponse.json({
      expressions: await listExpressions(auth.userId, id, parsed.data),
    });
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
  const parsed = expressionInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "表現文は必須です" }, { status: 400 });
  }
  try {
    const expression = await createExpression(auth.userId, id, parsed.data);
    return NextResponse.json({ expression });
  } catch (e) {
    return errorResponse(e);
  }
}
