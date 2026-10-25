import { NextResponse } from "next/server";
import { z } from "zod";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { clearChallengeCookie, readChallengeCookie } from "@/lib/passkey/challenge";
import { createLoginToken, verifyRegistration } from "@/lib/passkey/server";

const Schema = z.object({ credential: z.unknown() });

export async function POST(request: Request) {
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "認証情報が不正です" }, { status: 400 });
  }
  const challenge = await readChallengeCookie();
  if (!challenge || challenge.type !== "registration") {
    return NextResponse.json({ error: "登録セッションが無効です" }, { status: 400 });
  }
  try {
    await verifyRegistration(
      parsed.data.credential as RegistrationResponseJSON,
      challenge.challenge,
      challenge.userId,
    );
    await clearChallengeCookie();
    const loginToken = await createLoginToken(challenge.userId);
    return NextResponse.json({ ok: true, loginToken });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
