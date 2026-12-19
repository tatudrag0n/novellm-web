"use client";

import Link from "next/link";
import { useState } from "react";
import {
  PLANS,
  PLAN_ORDER,
  planPrice,
  type BillingInterval,
} from "@/lib/billing/plans";

export function PricingTable() {
  const [interval, setInterval] = useState<BillingInterval>("month");

  return (
    <div>
      <div className="flex items-center justify-center gap-2">
        <div className="flex border border-neutral-800 bg-neutral-900 p-0.5">
          {(["month", "year"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setInterval(v)}
              className={`px-4 py-1.5 text-xs transition-colors ${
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

      <div className="mx-auto mt-6 grid max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-2">
        <section className="border border-emerald-800 bg-emerald-950/20 p-4">
          <h2 className="text-xs font-semibold text-emerald-300">
            ベータ期間中の無料プランで使えるもの
          </h2>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-neutral-300">
            <li>・本文エディタ（作品20件まで、保存履歴100件まで表示）</li>
            <li>・AI校正・設定チェック（矛盾チェック）※BYOK</li>
            <li>・設定集・AI自動振り分け ※BYOK</li>
            <li>・AI本文生成 ※BYOK</li>
            <li>・AIチャット・会話シミュレーション ※BYOK</li>
            <li>・表紙・キャラクター画像の生成（月20枚まで）※BYOK</li>
            <li>・音声入力</li>
            <li>・着せ替え10種（ベータ期間中の登録で限定テーマ付き）・レイアウト編集</li>
          </ul>
        </section>
        <section className="border border-neutral-800 bg-neutral-900/60 p-4">
          <h2 className="text-xs font-semibold text-neutral-300">
            ベータ期間中の制限
          </h2>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-neutral-400">
            <li>・AIはBYOK（自分のAPIキー）のみ。運営AIは提供していません</li>
            <li>・作品は20件まで、画像生成は月20枚まで</li>
            <li>・有料プランは準備中で、購入もまだできません</li>
            <li>・正式版では下の表のプラン制限に戻る予定です</li>
          </ul>
        </section>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {PLAN_ORDER.map((id) => {
          const plan = PLANS[id];
          const isFree = id === "free";
          return (
            <section
              key={id}
              className={`flex flex-col border p-4 ${
                id === "light"
                  ? "border-emerald-700 bg-emerald-950/20"
                  : "border-neutral-800 bg-neutral-900/60"
              }`}
            >
              {id === "light" && (
                <span className="mb-1 w-fit bg-emerald-600 px-2 py-0.5 text-[9px] font-medium text-white">
                  おすすめ
                </span>
              )}
              <h2 className="text-sm font-semibold">{plan.name}</h2>
              <p className="text-[10px] text-neutral-500">{plan.tagline}</p>
              <p className="mt-2 text-xl font-bold">
                {isFree ? "¥0" : `¥${planPrice(id, interval).toLocaleString()}`}
                {!isFree && (
                  <span className="ml-1 text-[10px] font-normal text-neutral-500">
                    /{interval === "month" ? "月" : "年"}(税込)
                  </span>
                )}
              </p>
              <ul className="mt-2 flex-1 space-y-1 text-[10px] leading-relaxed text-neutral-400">
                {plan.highlights.map((h) => (
                  <li key={h}>・{h}</li>
                ))}
              </ul>
              {isFree ? (
                <Link
                  href="/signin"
                  className="mt-3 bg-emerald-600 px-3 py-1.5 text-center text-[11px] font-medium text-white transition-colors hover:bg-emerald-500"
                >
                  無料で始める
                </Link>
              ) : (
                <span className="mt-3 bg-neutral-800 px-3 py-1.5 text-center text-[11px] font-medium text-neutral-400">
                  準備中
                </span>
              )}
            </section>
          );
        })}
      </div>

      <p className="mt-4 text-center text-[10px] leading-relaxed text-neutral-500">
        ベータ期間中は有料プランを販売しておらず、無料プランのみ提供しています。
        AI は BYOK(ご自身の API キー)でのみ使え、その利用料は各プロバイダーへ直接お支払いください。
        有料プランの内容と価格は準備中の予定で、変更される場合があります。詳細は
        <Link href="/legal" className="underline decoration-dotted underline-offset-2 hover:text-neutral-300">
          特定商取引法に基づく表記
        </Link>
        をご確認ください。
      </p>
      <p className="mx-auto mt-2 max-w-2xl text-center text-[10px] leading-relaxed text-neutral-500">
        API キーを登録しなくても使える運営 AI は、ベータ期間中は提供していません。
        AI 機能を使うには、AI 設定からご自身の API キーを登録してください。
      </p>
    </div>
  );
}
