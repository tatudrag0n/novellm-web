import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { listFindings } from "@/lib/ai/store";

export async function GET(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const unitId = new URL(request.url).searchParams.get("unitId");
  if (!unitId) {
    return NextResponse.json({ error: "unitId が必要です" }, { status: 400 });
  }
  try {
    return NextResponse.json({ findings: await listFindings(auth.userId, unitId) });
  } catch (e) {
    return errorResponse(e);
  }
}
