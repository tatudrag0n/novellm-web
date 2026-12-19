import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { BillingManager } from "@/components/billing/BillingManager";
import { getCurrentUser } from "@/lib/auth";
import { getEffectivePlan, getSubscription } from "@/lib/billing/store";
import { isStripeConfigured } from "@/lib/billing/stripe";
import { paidPlansEnabled } from "@/lib/features";

export default async function BillingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin");
  const [plan, subscription] = await Promise.all([
    getEffectivePlan(user.id),
    getSubscription(user.id),
  ]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4">
          <h1 className="text-lg font-bold">プランとお支払い</h1>
          <p className="mt-1 text-[11px] text-neutral-500">
            ベータ期間中は無料プランのみ提供していますが、BYOK(ご自身の API キー)でほぼ全機能が使えます。AI の利用料は各プロバイダーへの直接のお支払いです。有料プランは準備中です。
          </p>
        </div>
        <BillingManager
          currentPlan={plan}
          subscription={subscription}
          stripeReady={isStripeConfigured()}
          paidPlansAvailable={paidPlansEnabled()}
        />
        <div className="mt-6 flex gap-3 text-[10px] text-neutral-500">
          <a href="/terms" className="hover:text-neutral-300">
            利用規約
          </a>
          <a href="/privacy" className="hover:text-neutral-300">
            プライバシーポリシー
          </a>
          <a href="/legal" className="hover:text-neutral-300">
            特定商取引法に基づく表記
          </a>
        </div>
      </main>
    </div>
  );
}
