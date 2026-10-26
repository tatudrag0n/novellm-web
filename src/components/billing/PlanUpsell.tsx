import Link from "next/link";

export function PlanUpsell({
  title,
  description,
  requiredPlan,
}: {
  title: string;
  description: string;
  requiredPlan: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-8 text-center">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-neutral-500">
        {description}
      </p>
      <Link
        href="/settings/billing"
        className="mt-4 inline-block rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
      >
        {requiredPlan} プランを見る
      </Link>
    </div>
  );
}
