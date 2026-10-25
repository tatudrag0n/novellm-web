import { NextResponse } from "next/server";
import { z } from "zod";
import { setChallengeCookie } from "@/lib/passkey/challenge";
import { createAuthenticationOptions } from "@/lib/passkey/server";

const Schema = z.object({
  email: z.email().max(200).optional(),
});

export async function POST(request: Request) {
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
