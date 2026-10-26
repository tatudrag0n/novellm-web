import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSubscription } from "@/lib/billing/store";
import { getStripe } from "@/lib/billing/stripe";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "決済が未設定です" }, { status: 503 });
  }
  const sub = await getSubscription(user.id);
  if (!sub.stripeCustomerId) {
    return NextResponse.json({ error: "契約情報がありません" }, { status: 404 });
  }
  try {
    const origin = process.env.AUTH_URL?.replace(/\/+$/, "") ?? new URL(request.url).origin;
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${origin}/settings/billing`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    return NextResponse.json(
      { error: `管理画面を開けませんでした: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
