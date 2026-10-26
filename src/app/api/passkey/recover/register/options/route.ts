import { NextResponse } from "next/server";
import { z } from "zod";
import { setChallengeCookie } from "@/lib/passkey/challenge";
import { findRecoveryToken } from "@/lib/passkey/recovery";
import { createRecoveryRegistrationOptions } from "@/lib/passkey/server";

const Schema = z.object({
  recoveryToken: z.string().min(10).max(200),
});

export async function POST(request: Request) {
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "復旧セッションが無効です" }, { status: 400 });
  }
  const found = await findRecoveryToken(parsed.data.recoveryToken);
  if (!found) {
    return NextResponse.json(
      { error: "復旧セッションの有効期限が切れました。もう一度お試しください" },
      { status: 400 },
    );
  }
  try {
    const options = await createRecoveryRegistrationOptions(found.userId);
    await setChallengeCookie({
      challenge: options.challenge,
      userId: found.userId,
      type: "recovery",
    });
    return NextResponse.json(options);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
