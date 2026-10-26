import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/billing/stripe";
import {
  findSubscriptionByCustomer,
  recordStripeEvent,
  upsertSubscription,
} from "@/lib/billing/store";
import {
  applyStripeSubscription,
  customerIdOf,
  resolveUserId,
  type SubscriptionLike,
} from "@/lib/billing/stripe-sync";

export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "webhook が未設定です" }, { status: 503 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "署名がありません" }, { status: 400 });
  }
  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, secret);
  } catch (e) {
    return NextResponse.json(
      { error: `署名検証に失敗しました: ${(e as Error).message}` },
      { status: 400 },
    );
  }

  // 同じイベントを二重に処理しない
  const fresh = await recordStripeEvent(event.id, event.type);
  if (!fresh) return NextResponse.json({ received: true, duplicate: true });

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id ?? session.metadata?.userId ?? null;
        const ref = session.subscription;
        const subscriptionId = typeof ref === "string" ? ref : ref?.id;
        if (userId && subscriptionId) {
          const sub = await stripe.subscriptions.retrieve(subscriptionId);
          await applyStripeSubscription(userId, sub as unknown as SubscriptionLike);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const like = sub as unknown as SubscriptionLike;
        const userId = await resolveUserId(like);
        if (userId) await applyStripeSubscription(userId, like);
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const like = sub as unknown as SubscriptionLike;
        const userId = await resolveUserId(like);
        if (userId) {
          await upsertSubscription({
            userId,
            plan: "free",
            status: "canceled",
            interval: like.metadata?.interval === "year" ? "year" : "month",
            stripeCustomerId: customerIdOf(like),
            stripeSubscriptionId: null,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
          });
        }
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const customer = invoice.customer;
        const customerId = typeof customer === "string" ? customer : (customer?.id ?? null);
        if (customerId) {
          const row = await findSubscriptionByCustomer(customerId);
          if (row) {
            await upsertSubscription({
              userId: row.userId,
              plan: row.plan,
              status: "past_due",
              interval: row.interval,
              stripeCustomerId: row.stripeCustomerId,
              stripeSubscriptionId: row.stripeSubscriptionId,
              currentPeriodEnd: row.currentPeriodEnd ? new Date(row.currentPeriodEnd) : null,
              cancelAtPeriodEnd: row.cancelAtPeriodEnd,
            });
          }
        }
        break;
      }
      default:
        break;
    }
  } catch (e) {
    console.error("[billing] webhook handler failed", event.type, (e as Error).message);
    // 500 を返して Stripe に再送させる
    return NextResponse.json({ error: "処理に失敗しました" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
