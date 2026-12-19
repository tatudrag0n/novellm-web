import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getSubscription, updateStripeCustomer } from "@/lib/billing/store";
import { checkoutPrice, getStripe } from "@/lib/billing/stripe";
import { paidPlansEnabled } from "@/lib/features";

const Schema = z.object({
  plan: z.enum(["light", "medium", "heavy", "nova"]),
  interval: z.enum(["month", "year"]),
});

export async function POST(request: Request) {
  // ベータ期間中は有料プランを販売しない(fail-closed)。
  // Stripe の環境変数が設定されていても、明示フラグがなければ止める。
  if (!paidPlansEnabled()) {
    return NextResponse.json(
      { error: "有料プランは準備中です。ベータ期間中は無料プランのみ提供しています。" },
      { status: 503 },
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "決済が未設定です(STRIPE_SECRET_KEY)" }, { status: 503 });
  }
  const price = checkoutPrice(parsed.data.plan, parsed.data.interval);
  if (!price) {
    return NextResponse.json(
      { error: "価格が未設定です(STRIPE_PRICE_* 環境変数を設定してください)" },
      { status: 503 },
    );
  }

  try {
    const sub = await getSubscription(user.id);
    let customerId = sub.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await updateStripeCustomer(user.id, customerId);
    }

    const origin = process.env.AUTH_URL?.replace(/\/+$/, "") ?? new URL(request.url).origin;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price, quantity: 1 }],
      success_url: `${origin}/settings/billing?checkout=success`,
      cancel_url: `${origin}/settings/billing?checkout=cancel`,
      client_reference_id: user.id,
      subscription_data: {
        metadata: {
          userId: user.id,
          plan: parsed.data.plan,
          interval: parsed.data.interval,
        },
      },
      allow_promotion_codes: true,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[billing] checkout failed", (e as Error).message);
    return NextResponse.json(
      { error: `決済ページを作成できませんでした: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
