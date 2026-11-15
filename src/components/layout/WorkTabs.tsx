import { getSiteSettings } from "@/lib/site-settings/store";
import { WORK_TAB_PATH, visibleWorkTabs } from "@/lib/site-settings/types";
import { WorkTabsNav, type WorkTabLink } from "./WorkTabsNav";

/**
 * 作品内のタブ。
 *
 * どのタブをどの順で出すかは管理画面の「サイト設定」から読む（非表示のタブは描画しない）。
 * サーバーコンポーネントのままなので、呼び出し側は従来どおり `<WorkTabs workId={id} />` でよい。
 */
export async function WorkTabs({ workId }: { workId: string }) {
  const settings = await getSiteSettings();
  const tabs: WorkTabLink[] = visibleWorkTabs(settings).map((tab) => ({
    key: tab.key,
    label: tab.label,
    path: WORK_TAB_PATH[tab.key],
  }));

  return <WorkTabsNav workId={workId} tabs={tabs} />;
}
