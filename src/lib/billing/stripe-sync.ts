import { asPlanId, priceIdFor, type PlanId } from "./plans";
import { findSubscriptionByCustomer, upsertSubscription, type SubscriptionRow } from "./store";

export type SubscriptionLike = {
  id: string;
  customer: string | { id: string } | null;
  status: string;
  metadata?: Record<string, string> | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items?: {
    data?: Array<{
      current_period_end?: number;
      price?: { id?: string };
    }>;
  };
};

export function customerIdOf(sub: SubscriptionLike): string | null {
  if (typeof sub.customer === "string") return sub.customer;
  return sub.customer?.id ?? null;
}

export function periodEndOf(sub: SubscriptionLike): Date | null {
  const seconds = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

/** Price ID からプランを逆引きする(metadata がない場合の保険) */
export function planFromPriceId(priceId: string | undefined): PlanId {
  if (!priceId) return "free";
  for (const plan of ["light", "medium", "heavy", "nova"] as const) {
    for (const interval of ["month", "year"] as const) {
      if (priceIdFor(plan, interval) === priceId) return plan;
    }
  }
  return "free";
}

const STATUS_MAP: Record<string, SubscriptionRow["status"]> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  canceled: "canceled",
  unpaid: "past_due",
  incomplete: "inactive",
  incomplete_expired: "canceled",
  paused: "inactive",
};

export async function applyStripeSubscription(
  userId: string,
  sub: SubscriptionLike,
): Promise<void> {
  const status = STATUS_MAP[sub.status] ?? "inactive";
  const metadataPlan = asPlanId(sub.metadata?.plan);
  const pricePlan = planFromPriceId(sub.items?.data?.[0]?.price?.id);
  const basePlan = metadataPlan !== "free" ? metadataPlan : pricePlan;
  const plan: PlanId =
    status === "active" || status === "trialing" || status === "past_due" ? basePlan : "free";
  const interval = sub.metadata?.interval === "year" ? "year" : "month";
  await upsertSubscription({
    userId,
    plan,
    status,
    interval,
    stripeCustomerId: customerIdOf(sub),
    stripeSubscriptionId: sub.id,
    currentPeriodEnd: periodEndOf(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
  });
}

export async function resolveUserId(sub: SubscriptionLike): Promise<string | null> {
  if (sub.metadata?.userId) return sub.metadata.userId;
  const customerId = customerIdOf(sub);
  if (!customerId) return null;
  const row = await findSubscriptionByCustomer(customerId);
  return row?.userId ?? null;
}
