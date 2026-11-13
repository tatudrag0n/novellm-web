import { NextResponse } from "next/server";
import { z } from "zod";
import { registerWithPassword } from "@/lib/password";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

const Schema = z.object({
  email: z.email().max(200),
  password: z.string().max(200),
  name: z.string().max(100).optional(),
  acceptedTerms: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (!(await checkRateLimit(`password-register:${clientIp(request)}`, 10, 600))) {
    return rateLimitedResponse();
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力内容が不正です" }, { status: 400 });
  }
  try {
    await registerWithPassword(parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
