import Stripe from "stripe";
import { priceIdFor, type BillingInterval, type PlanId } from "./plans";

let client: Stripe | null = null;

/** Stripe クライアント。未設定なら null(課金画面は準備中表示) */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!client) {
    client = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  }
  return client;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function checkoutPrice(plan: PlanId, interval: BillingInterval): string | null {
  if (plan === "free") return null;
  return priceIdFor(plan, interval);
}
