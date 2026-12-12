import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { getStripe } from "@/lib/billing/stripe";
import { getSubscription } from "@/lib/billing/store";
import {
  collectImageKeysForUser,
  deleteImagesBestEffort,
} from "@/lib/images/cleanup";

/**
 * アカウントを削除する。
 * 有効なサブスクリプションがあれば先に Stripe 側で解約する(課金を止めるため)。
 * 作品・設定・API キー・パスキーなどは users の ON DELETE CASCADE で消える。
 * 画像の KV 実体は CASCADE では消えないため、キーを先に集めて DB 削除後に消す
 * (失敗してもアカウント削除は止めない。cleanup.ts 参照)。
 */
export async function deleteAccount(userId: string): Promise<void> {
  const sub = await getSubscription(userId);
  if (sub.stripeSubscriptionId) {
    const stripe = getStripe();
    if (!stripe) {
      throw new Error("決済の解約に失敗しました(Stripe が未設定です)");
    }
    try {
      await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
    } catch (e) {
      throw new Error(`決済の解約に失敗しました: ${(e as Error).message}`);
    }
  }
  const imageKeys = await collectImageKeysForUser(userId);
  const db = await getDb();
  await db.delete(users).where(eq(users.id, userId));
  await deleteImagesBestEffort(imageKeys);
}
