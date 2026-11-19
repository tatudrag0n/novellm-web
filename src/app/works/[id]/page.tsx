import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { WorkEditor } from "@/components/works/WorkEditor";
import { getCurrentUserId } from "@/lib/auth";
import { getEffectivePlan } from "@/lib/billing/store";
import { getDocForOwnedUnit, getWork, listUnitsForWork } from "@/lib/works/store";

export default async function WorkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/signin");
  const { id } = await params;
  // 設定集の「本文として振り分け」から来た場合は資料 ID を受け取る
  const resolvedSearchParams = await searchParams;
  const rawDistributeDoc = resolvedSearchParams.distributeDoc;
  const distributeDocId = typeof rawDistributeDoc === "string" ? rawDistributeDoc : null;
  // AIチャットなどから、対象の話を開く場合に使う。作品に属する ID だけ採用する。
  const rawUnitId = resolvedSearchParams.unit;
  const requestedUnitId = typeof rawUnitId === "string" ? rawUnitId : null;
  const [work, units, plan] = await Promise.all([
    getWork(userId, id),
    listUnitsForWork(id),
    getEffectivePlan(userId),
  ]);
  if (!work) notFound();
  // 開く対象が指定されていればそちらを優先し、本文もサーバー側で渡して追加往復をなくす。
  const initialUnit = units.find((unit) => unit.id === requestedUnitId) ?? units[0] ?? null;
  const initialDoc = initialUnit ? await getDocForOwnedUnit(initialUnit.id) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <WorkEditor
        work={work}
        initialUnits={units}
        initialDoc={initialDoc}
        initialUnitId={initialUnit?.id ?? null}
        plan={plan}
        initialDistributeDocId={distributeDocId}
      />
    </div>
  );
}
