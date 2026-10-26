import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { generateRecoveryCodes, replaceRecoveryCodes } from "@/lib/passkey/recovery";

export async function POST() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    const codes = generateRecoveryCodes(10);
    await replaceRecoveryCodes(auth.userId, codes);
    return NextResponse.json({ codes });
  } catch (e) {
    return errorResponse(e);
  }
}
