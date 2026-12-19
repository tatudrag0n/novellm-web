import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { stripeEvents, subscriptions, users, works } from "@/lib/db/schema";
import {
  BETA_FULL_ACCESS,
  BETA_REVISIONS_LIMIT,
  BETA_WORKS_LIMIT,
} from "@/lib/beta-access";
import { asPlanId, hasFeature, PLANS, type Feature, type PlanId } from "./plans";

export interface SubscriptionRow {
  userId: string;
  plan: PlanId;
  status: "active" | "trialing" | "past_due" | "canceled" | "inactive";
  interval: "month" | "year";
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

function toRow(row: typeof subscriptions.$inferSelect): SubscriptionRow {
  return {
    userId: row.userId,
    plan: asPlanId(row.plan),
    status: row.status,
    interval: row.interval,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    currentPeriodEnd: row.currentPeriodEnd ? row.currentPeriodEnd.toISOString() : null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd === 1,
  };
}

const FREE_ROW: Omit<SubscriptionRow, "userId"> = {
  plan: "free",
  status: "inactive",
  interval: "month",
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
};

export async function getSubscription(userId: string): Promise<SubscriptionRow> {
  const db = await getDb();
  const row = (
    await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  )[0];
  return row ? toRow(row) : { userId, ...FREE_ROW };
}

/** 運営アカウントは常に最上位として扱う */
async function isOwner(userId: string): Promise<boolean> {
  const raw = process.env.BILLING_OWNER_EMAILS;
  if (!raw) return false;
  const emails = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== "");
  if (emails.length === 0) return false;
  const db = await getDb();
  const row = (
    await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  return Boolean(row && emails.includes(row.email.toLowerCase()));
}

/** サイト設定など管理画面向けのオーナー判定(API とページの両方から使う) */
export async function isSiteOwner(userId: string): Promise<boolean> {
  if (await isOwner(userId)) return true;
  // BILLING_OWNER_EMAILS の設定漏れ・不一致で管理画面の利用者が不在にならないよう、
  // 最初に作成されたアカウント(サイト開設者)も管理者として扱う。
  // 課金判定(isOwner)には影響させない。
  try {
    const db = await getDb();
    const [first] = await db
      .select({ id: users.id })
      .from(users)
      .orderBy(users.createdAt)
      .limit(1);
    return first?.id === userId;
  } catch {
    return false;
  }
}

/** 実際に適用されるプラン(期限切れ・未払いを考慮) */
export async function getEffectivePlan(userId: string): Promise<PlanId> {
  if (await isOwner(userId)) return "nova";
  const sub = await getSubscription(userId);
  if (sub.status === "active" || sub.status === "trialing" || sub.status === "past_due") {
    return sub.plan;
  }
  return "free";
}

export async function canUseFeature(userId: string, feature: Feature): Promise<boolean> {
  return hasFeature(await getEffectivePlan(userId), feature);
}

export async function upsertSubscription(input: {
  userId: string;
  plan: PlanId;
  status: SubscriptionRow["status"];
  interval: "month" | "year";
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
}): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db
    .insert(subscriptions)
    .values({
      userId: input.userId,
      plan: input.plan,
      status: input.status,
      interval: input.interval,
      stripeCustomerId: input.stripeCustomerId ?? null,
      stripeSubscriptionId: input.stripeSubscriptionId ?? null,
      currentPeriodEnd: input.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ? 1 : 0,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: {
        plan: input.plan,
        status: input.status,
        interval: input.interval,
        stripeCustomerId: input.stripeCustomerId ?? null,
        stripeSubscriptionId: input.stripeSubscriptionId ?? null,
        currentPeriodEnd: input.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: input.cancelAtPeriodEnd ? 1 : 0,
        updatedAt: now,
      },
    });
}

export async function updateStripeCustomer(userId: string, customerId: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(subscriptions)
    .values({ userId, stripeCustomerId: customerId })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: { stripeCustomerId: customerId, updatedAt: new Date() },
    });
}

export async function findSubscriptionByCustomer(
  customerId: string,
): Promise<SubscriptionRow | null> {
  const db = await getDb();
  const row = (
    await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.stripeCustomerId, customerId))
      .limit(1)
  )[0];
  return row ? toRow(row) : null;
}

/** 同じイベントを二重処理しない。初回なら true */
export async function recordStripeEvent(id: string, type: string): Promise<boolean> {
  const db = await getDb();
  const inserted = await db
    .insert(stripeEvents)
    .values({ id, type })
    .onConflictDoNothing()
    .returning({ id: stripeEvents.id });
  return inserted.length > 0;
}

/**
 * 作品数・保存履歴の上限。ベータ期間中は Free でも作品 20 件・
 * 履歴表示 100 件まで緩める(無制限にはしない。理由は beta-access.ts)。
 * 有料プランの無制限(null)はそのまま。
 */
export function planLimits(
  plan: PlanId,
  betaFullAccess: boolean = BETA_FULL_ACCESS,
): { works: number | null; revisions: number | null } {
  const works = PLANS[plan].worksLimit;
  const revisions = PLANS[plan].revisionsLimit;
  if (!betaFullAccess) return { works, revisions };
  return {
    works: works === null ? null : Math.max(works, BETA_WORKS_LIMIT),
    revisions: revisions === null ? null : Math.max(revisions, BETA_REVISIONS_LIMIT),
  };
}

export async function countWorks(userId: string): Promise<number> {
  const db = await getDb();
  const rows = await db.select({ id: works.id }).from(works).where(eq(works.userId, userId));
  return rows.length;
}
