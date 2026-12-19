import { NextResponse } from "next/server";
import { z } from "zod";
import { setChallengeCookie } from "@/lib/passkey/challenge";
import { createRegistrationOptions } from "@/lib/passkey/server";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200),
  name: z.string().max(100).optional(),
  acceptedTerms: z.boolean().optional(),
  ageDeclared: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (!(await checkRateLimit(`register:${clientIp(request)}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "メールアドレスが不正です" }, { status: 400 });
  }
  try {
    const { options, userId } = await createRegistrationOptions(parsed.data);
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
