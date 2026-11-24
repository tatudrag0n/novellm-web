import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getDb } from "@/lib/db";
import { getWorkProvenance } from "@/lib/works/provenance";
import { getWork } from "@/lib/works/store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    const work = await getWork(auth.userId, id);
    if (!work) return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
    const db = await getDb();
    const provenance = await getWorkProvenance(db, id);
    return NextResponse.json({
      provenance: {
        totals: provenance.totals,
        units: provenance.units.map((u) => ({ unitId: u.unitId, totals: u.totals })),
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
