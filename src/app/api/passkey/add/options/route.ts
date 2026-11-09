import { NextResponse } from "next/server";
import { setChallengeCookie } from "@/lib/passkey/challenge";
import { createAddCredentialOptions } from "@/lib/passkey/server";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  if (!(await checkRateLimit(`passkey-add:${user.id}`, 10, 600))) {
    return rateLimitedResponse();
  }
  try {
    const { options, userId } = await createAddCredentialOptions(user.id);
    await setChallengeCookie({
      challenge: options.challenge,
      userId,
      type: "registration",
    });
    return NextResponse.json(options);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
