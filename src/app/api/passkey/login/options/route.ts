import { NextResponse } from "next/server";
import { z } from "zod";
import { setChallengeCookie } from "@/lib/passkey/challenge";
import { createAuthenticationOptions } from "@/lib/passkey/server";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200).optional(),
});

export async function POST(request: Request) {
  if (!(await checkRateLimit(`login:${clientIp(request)}`, 30, 60))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "メールアドレスが不正です" }, { status: 400 });
  }
  try {
    const { options } = await createAuthenticationOptions(parsed.data.email);
    await setChallengeCookie({
      challenge: options.challenge,
      userId: "",
      type: "authentication",
    });
    return NextResponse.json(options);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
