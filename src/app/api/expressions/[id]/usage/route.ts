import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { recordUsage } from "@/lib/expressions/store";
import { expressionUsageSchema } from "@/lib/expressions/validate";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = expressionUsageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "話を指定してください" }, { status: 400 });
  }
  try {
    await recordUsage(auth.userId, id, parsed.data.unitId, parsed.data.note ?? "");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
