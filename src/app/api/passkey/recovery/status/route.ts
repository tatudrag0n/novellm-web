import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { countUnusedRecoveryCodes } from "@/lib/passkey/recovery";
import { listCredentialSummaries } from "@/lib/passkey/server";

export async function GET() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    const [remaining, credentials] = await Promise.all([
      countUnusedRecoveryCodes(auth.userId),
      listCredentialSummaries(auth.userId),
    ]);
    return NextResponse.json({ remaining, credentials });
  } catch (e) {
    return errorResponse(e);
  }
}
