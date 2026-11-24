import type { ProvenanceTotals } from "@/lib/works/provenance-core";

/**
 * 来歴（AI 生成度）の内訳バー。エディタ・公開ページ共用（表示専用）。
 * 色: 人力=緑 / AI生成=紫 / AI改稿=薄紫 / 外部貼付=橙 / 記録なし=灰。
 */
const SEGMENTS: {
  key: "human" | "ai" | "aiEdited" | "paste" | "unknown";
  label: string;
  className: string;
}[] = [
  { key: "human", label: "人力", className: "bg-emerald-500" },
  { key: "ai", label: "AI生成", className: "bg-violet-500" },
  { key: "aiEdited", label: "AI改稿", className: "bg-violet-300" },
  { key: "paste", label: "外部貼付", className: "bg-amber-500" },
  { key: "unknown", label: "記録なし", className: "bg-neutral-600" },
];

export function aiRatePercent(totals: ProvenanceTotals): number {
  return Math.round(totals.aiRate * 1000) / 10;
}

export function ProvenanceBar({
  totals,
  showLegend = true,
}: {
  totals: ProvenanceTotals;
  showLegend?: boolean;
}) {
  if (totals.total === 0) {
    return <p className="text-[11px] text-neutral-500">まだ本文がありません</p>;
  }
  return (
    <div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-800"
        role="img"
        aria-label={`AI生成度 ${aiRatePercent(totals)}%`}
      >
        {SEGMENTS.map((seg) => {
          const value = totals[seg.key];
          if (value === 0) return null;
          return (
            <div
              key={seg.key}
              className={seg.className}
              style={{ width: `${(value / totals.total) * 100}%` }}
              title={`${seg.label} ${value.toLocaleString()}字`}
            />
          );
        })}
      </div>
      {showLegend && (
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-neutral-400">
          {SEGMENTS.map((seg) => {
            const value = totals[seg.key];
            if (value === 0) return null;
            return (
              <li key={seg.key} className="flex items-center gap-1">
                <span className={`inline-block h-2 w-2 rounded-sm ${seg.className}`} />
                {seg.label} {Math.round((value / totals.total) * 1000) / 10}%
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
