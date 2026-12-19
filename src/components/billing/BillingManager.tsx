"use client";

import Link from "next/link";
import { useState } from "react";
import {
  PLANS,
  PLAN_ORDER,
  planPrice,
  type BillingInterval,
  type PlanId,
} from "@/lib/billing/plans";
import type { SubscriptionRow } from "@/lib/billing/store";

const STATUS_LABEL: Record<SubscriptionRow["status"], string> = {
  active: "有効",
  trialing: "トライアル中",
  past_due: "支払い待ち",
  canceled: "解約済み",
  inactive: "未契約",
};

export function BillingManager({
  currentPlan,
  subscription,
  stripeReady,
  paidPlansAvailable,
}: {
  currentPlan: PlanId;
  subscription: SubscriptionRow;
  stripeReady: boolean;
  /** 有料プラン販売ゲート。ベータ期間中は false で購入ボタンを出さない */
  paidPlansAvailable: boolean;
}) {
  const [interval, setInterval] = useState<BillingInterval>(subscription.interval ?? "month");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startCheckout = async (plan: PlanId): Promise<void> => {
    setBusy(plan);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, interval }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "決済ページを開けませんでした");
      window.location.assign(data.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const openPortal = async (): Promise<void> => {
    setBusy("portal");
    setError(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "管理画面を開けませんでした");
      window.location.assign(data.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const current = PLANS[currentPlan];

  return (
    <div className="space-y-5">
      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">現在のプラン</h2>
          <span className="bg-emerald-950 px-2 py-0.5 text-[10px] text-emerald-300">
            {current.name}
          </span>
          <span className="text-[10px] text-neutral-500">
            {STATUS_LABEL[subscription.status]}
          </span>
          {subscription.currentPeriodEnd && (
            <span className="text-[10px] text-neutral-500">
              次回更新: {new Date(subscription.currentPeriodEnd).toLocaleDateString("ja-JP")}
            </span>
          )}
          {subscription.cancelAtPeriodEnd && (
            <span className="text-[10px] text-amber-400">期間終了時に Free へ戻ります</span>
          )}
          {subscription.stripeCustomerId && (
            <button
              type="button"
              onClick={() => void openPortal()}
              disabled={busy !== null}
              className="ml-auto bg-neutral-800 px-3 py-1.5 text-[11px] text-neutral-200 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              {busy === "portal" ? "開いています…" : "契約を管理"}
            </button>
          )}
        </div>
        <p className="mt-1 text-[11px] text-neutral-500">{current.tagline}</p>
      </section>

      {!paidPlansAvailable && (
        <p className="border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-[11px] text-neutral-300">
          有料プランは準備中で、現在は購入できません。ベータ期間中は BYOK でほぼ全機能が使えます。
        </p>
      )}
      {paidPlansAvailable && !stripeReady && (
        <p className="border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-300">
          Stripe が未設定のため、現在は購入できません(STRIPE_SECRET_KEY と価格 ID を設定してください)。
        </p>
      )}
      {error && (
        <p className="border border-red-900/40 bg-red-950/20 px-3 py-2 text-[11px] text-red-400">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <span className="text-[11px] text-neutral-500">支払い周期</span>
        <div className="flex border border-neutral-800 bg-neutral-900 p-0.5">
          {(["month", "year"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setInterval(v)}
              className={`px-3 py-1 text-[11px] transition-colors ${
                interval === v
                  ? "bg-emerald-600 font-medium text-white"
                  : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {v === "month" ? "月払い" : "年払い(2か月分お得)"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {PLAN_ORDER.filter((id) => id !== "free").map((id) => {
          const plan = PLANS[id];
          const isCurrent = currentPlan === id && subscription.status === "active";
          return (
            <section
              key={id}
              className={`flex flex-col border p-4 ${
                isCurrent
                  ? "border-emerald-700 bg-emerald-950/20"
                  : "border-neutral-800 bg-neutral-900/60"
              }`}
            >
              <h3 className="text-sm font-semibold">{plan.name}</h3>
              <p className="text-[10px] text-neutral-500">{plan.tagline}</p>
              <p className="mt-2 text-lg font-bold">
                ¥{planPrice(id, interval).toLocaleString()}
                <span className="ml-1 text-[10px] font-normal text-neutral-500">
                  /{interval === "month" ? "月" : "年"}(税込)
                </span>
              </p>
              <ul className="mt-2 flex-1 space-y-1 text-[10px] text-neutral-400">
                {plan.highlights.map((h) => (
                  <li key={h}>・{h}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => void startCheckout(id)}
                disabled={!paidPlansAvailable || !stripeReady || busy !== null || isCurrent}
                className="mt-3 bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
              >
                {isCurrent
                  ? "現在のプラン"
                  : !paidPlansAvailable
                    ? "準備中"
                    : busy === id
                      ? "移動中…"
                      : "このプランにする"}
              </button>
            </section>
          );
        })}
      </div>

      <p className="text-[10px] leading-relaxed text-neutral-500">
        料金は税込です。年払いは 2 か月分お得です。有料プランは解約しない限り、選択した周期で
        自動更新され、更新時に自動で決済されます。解約は「契約を管理」からいつでも行えます
        (期間終了までは利用でき、日割り精算・返金はありません)。決済完了後の返金は原則として
        行いません。AI の利用料は各プロバイダーとの契約になります。詳細は
        <Link href="/legal" className="underline decoration-dotted underline-offset-2 hover:text-neutral-300">
          特定商取引法に基づく表記
        </Link>
        をご確認ください。
      </p>
    </div>
  );
}
