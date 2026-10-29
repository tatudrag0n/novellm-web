"use client";

import { useState } from "react";
import { ProviderSettings } from "./ProviderSettings";
import { PLANS, aiLimits, type PlanId } from "@/lib/billing/plans";
import type { ProviderRecord } from "@/lib/byok/types";
import type { AiUsageSummary } from "@/lib/ai/quota";
import type { AiMode } from "@/lib/ai/settings";

export function AiModeSettings({
  initialMode,
  plan,
  usage,
  providers,
}: {
  initialMode: AiMode;
  plan: PlanId;
  usage: AiUsageSummary;
  providers: ProviderRecord[];
}) {
  const isFree = plan === "free";
  const [mode, setMode] = useState<AiMode>(isFree ? "byok" : initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limits = aiLimits(plan);
  const textPct =
    limits.textTokensPerMonth > 0
      ? Math.min(100, Math.round((usage.textTokens / limits.textTokensPerMonth) * 100))
      : 0;

  const change = async (next: AiMode): Promise<void> => {
    if (next === mode) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: next }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "変更に失敗しました");
      setMode(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
        <h2 className="text-sm font-semibold">AI の使い方</h2>
        <p className="mt-1 text-[11px] text-neutral-500">
          運営 AI は API キーの登録なしですぐ使えます。上級者は自分のキーに切り替えられます。
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void change("operator")}
            disabled={busy || isFree}
            className={`rounded-lg border p-3 text-left transition-colors ${
              isFree
                ? "border-neutral-800 bg-neutral-950/20 opacity-50"
                : mode === "operator"
                  ? "border-emerald-700 bg-emerald-950/30"
                  : "border-neutral-800 bg-neutral-950/40 hover:border-neutral-600"
            }`}
          >
            <span className="flex items-center gap-2 text-xs font-semibold">
              運営 AI
              {!isFree && (
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] text-white">
                  おすすめ
                </span>
              )}
            </span>
            <span className="mt-1 block text-[10px] leading-relaxed text-neutral-500">
              {isFree
                ? "Free プランでは利用できません。"
                : `API キー不要。${PLANS[plan].name} プランの月次枠内で利用できます。`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void change("byok")}
            disabled={busy}
            className={`rounded-lg border p-3 text-left transition-colors ${
              mode === "byok"
                ? "border-emerald-700 bg-emerald-950/30"
                : "border-neutral-800 bg-neutral-950/40 hover:border-neutral-600"
            }`}
          >
            <span className="text-xs font-semibold">自分の API キー(BYOK)</span>
            <span className="mt-1 block text-[10px] leading-relaxed text-neutral-500">
              上級者向け。利用料はプロバイダーに直接支払います。月次枠の制限はありません。
            </span>
          </button>
        </div>

        {!isFree && (
          <div className="mt-4 rounded-lg border border-neutral-800 bg-neutral-950/40 p-3">
            <div className="flex items-center justify-between text-[11px] text-neutral-400">
              <span>今月のテキスト利用</span>
              <span className="tabular-nums">
                {usage.textTokens.toLocaleString()} /{" "}
                {limits.textTokensPerMonth.toLocaleString()} トークン
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-neutral-800">
              <div className="h-full rounded bg-emerald-500" style={{ width: `${textPct}%` }} />
            </div>
            {limits.imagesPerMonth > 0 && (
              <p className="mt-2 text-[10px] text-neutral-500">
                画像: {usage.imageCount} / {limits.imagesPerMonth} 枚
              </p>
            )}
            <p className="mt-2 text-[10px] text-neutral-600">
              月次枠は毎月 1 日(JST)にリセットされます。上限に達すると翌月まで AI を利用できません。
            </p>
          </div>
        )}
        {isFree && (
          <p className="mt-4 text-[10px] leading-relaxed text-neutral-500">
            Free プランでは運営 AI は利用できません。BYOK(自分の API キー)で AI 機能を利用できます。
          </p>
        )}

        {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
      </section>

      {mode === "byok" ? (
        <ProviderSettings initialProviders={providers} />
      ) : (
        <p className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4 text-[11px] leading-relaxed text-neutral-500">
          運営 AI を使用中です。API キーの登録は不要です。自分のキーを使う場合は上の
          「自分の API キー(BYOK)」に切り替えてください。
        </p>
      )}
    </div>
  );
}
