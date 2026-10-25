import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { restoreRevision } from "@/lib/works/store";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; revId: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id, revId } = await params;
  try {
    const doc = await restoreRevision(auth.userId, id, revId);
    return NextResponse.json({ doc });
  } catch (e) {
    return errorResponse(e);
  }
}
