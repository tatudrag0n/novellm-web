import { NextResponse } from "next/server";
import { z } from "zod";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { clearChallengeCookie, readChallengeCookie } from "@/lib/passkey/challenge";
import { clearRecoveryCodes, consumeRecoveryToken } from "@/lib/passkey/recovery";
import { createLoginToken, replaceUserCredentials } from "@/lib/passkey/server";

const Schema = z.object({
  recoveryToken: z.string().min(10).max(200),
  credential: z.unknown(),
});

export async function POST(request: Request) {
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "認証情報が不正です" }, { status: 400 });
  }
  const challenge = await readChallengeCookie();
  if (!challenge || challenge.type !== "recovery") {
    return NextResponse.json({ error: "登録セッションが無効です" }, { status: 400 });
  }
  const consumed = await consumeRecoveryToken(parsed.data.recoveryToken);
  if (!consumed || consumed.userId !== challenge.userId) {
    return NextResponse.json({ error: "復旧セッションが無効です" }, { status: 400 });
  }
  try {
    // 紛失した端末のパスキーを無効化し、新しい 1 本に置き換える
    await replaceUserCredentials(
      parsed.data.credential as RegistrationResponseJSON,
      challenge.challenge,
      consumed.userId,
    );
    // 使われなかった復旧コードも破棄する
    await clearRecoveryCodes(consumed.userId);
    await clearChallengeCookie();
    const loginToken = await createLoginToken(consumed.userId);
    return NextResponse.json({ ok: true, loginToken });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
