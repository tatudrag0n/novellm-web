"use client";

import { useEffect, useState } from "react";
import type { ProvenanceTotals } from "@/lib/works/provenance-core";
import { ProvenanceBar, aiRatePercent } from "./ProvenanceBar";

interface WorkProvenanceResponse {
  totals: ProvenanceTotals;
  units: { unitId: string; totals: ProvenanceTotals }[];
}

/**
 * エディタ内の AI 生成度メーター。作品全体と表示中の話の内訳を見せる。
 * nonce が変わるたび（保存・AI 操作の適用後）に再取得する。
 */
export function ProvenanceMeter({
  workId,
  activeUnitId,
  nonce,
}: {
  workId: string;
  activeUnitId: string | null;
  nonce: number;
}) {
  const [data, setData] = useState<WorkProvenanceResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/works/${workId}/provenance`, { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { provenance?: WorkProvenanceResponse };
        if (!cancelled && body.provenance) setData(body.provenance);
      } catch {
        // メーターは補助表示なので失敗しても黙る
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workId, nonce]);

  if (!data) return null;
  const active = data.units.find((u) => u.unitId === activeUnitId);

  return (
    <div className="border-t border-neutral-800 px-3 py-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-semibold text-neutral-300">AI生成度（制作記録）</span>
        <span className="text-[11px] text-neutral-400">
          作品全体 <span className="font-semibold text-neutral-100">{aiRatePercent(data.totals)}%</span>
        </span>
      </div>
      <div className="mt-1.5">
        <ProvenanceBar totals={data.totals} />
      </div>
      {active && active.totals.total > 0 && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] text-neutral-400">この話</span>
            <span className="text-[11px] text-neutral-400">
              AI <span className="font-semibold text-neutral-200">{aiRatePercent(active.totals)}%</span>
            </span>
          </div>
          <div className="mt-1">
            <ProvenanceBar totals={active.totals} showLegend={false} />
          </div>
        </div>
      )}
      <p className="mt-1.5 text-[10px] leading-relaxed text-neutral-500">
        Novellm 内の制作記録から算出しています。記録開始前の文章は「記録なし」になります。
      </p>
    </div>
  );
}
