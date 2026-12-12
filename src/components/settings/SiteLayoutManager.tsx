"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DragEvent, ReactElement } from "react";
import {
  DEFAULT_SITE_SETTINGS,
  HEADER_NAV_HREF,
  SITE_LABEL_MAX,
  SITE_SETTINGS_VERSION,
  SITE_THEME_DEFAULTS,
  visibleHeaderNav,
  visibleWorkTabs,
  type SiteHeaderNavItem,
  type SiteHeaderNavKey,
  type SiteSettings,
  type SiteThemeDefault,
  type SiteWorkTabItem,
} from "@/lib/site-settings/types";
import {
  moveItemToKey,
  moveVisibleTo,
  setVisible,
} from "@/lib/site-settings/reorder";

type SaveStatus = "idle" | "saving" | "saved" | "error";

type BuildResult =
  | { ok: true; value: SiteSettings }
  | { ok: false; message: string };

type ListId = "headerNav" | "workTabs";

type ChipVariant = "editor" | "preview-header" | "preview-tabs";

type ChipItem = { key: string; label: string; visible: boolean };

/** ドラッグ中の項目(リストをまたいだドロップを弾くため list も持つ) */
type DragState = { list: ListId; key: string };

/** ドロップ先。key=null は「表示中エリアの空白(末尾へ追加)」を表す */
type DropTarget = { list: ListId; key: string | null };

/** いま強調中の非表示ドロップ領域(プレビュー内は両リスト共通の 1 か所) */
type TrayHover = ListId | "preview";

/** 作品タブのうち非表示にできない項目(visibleWorkTabs は本文を必ず残す) */
const LOCKED_WORK_TAB_KEY = "body";

const THEME_LABEL: Record<SiteThemeDefault, string> = {
  paper: "紙色",
  bunko: "文庫",
  sakura: "桜",
  mori: "森",
  yuki: "雪",
  yozora: "夜空",
  neko: "猫",
  umi: "海",
  system: "システム",
};

const inputClass =
  "mt-1 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";
const segmentClass =
  "border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 transition-colors hover:bg-neutral-800";
const activeSegmentClass =
  "border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs text-emerald-300";
const primaryButtonClass =
  "border border-emerald-700 bg-emerald-950 px-4 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-50";
const secondaryButtonClass =
  "border border-neutral-700 px-4 py-2 text-xs text-neutral-300 transition-colors hover:bg-neutral-800 disabled:opacity-50";
const miniButtonClass =
  "border border-neutral-700 px-1 py-0.5 text-[10px] leading-3 text-neutral-400 transition-colors hover:bg-neutral-700 hover:text-neutral-200 disabled:opacity-25";
const sectionClass = "border border-neutral-800 bg-neutral-900/60 p-4";
const hintClass = "mt-1 text-[11px] text-neutral-500";
const indicatorClass = "mx-0.5 h-5 w-0.5 shrink-0 bg-emerald-500";
const trayClass =
  "mt-2 flex min-h-[2.5rem] flex-wrap items-center gap-1.5 border border-dashed border-neutral-700 bg-neutral-900/20 p-2";
const trayActiveClass =
  "mt-2 flex min-h-[2.5rem] flex-wrap items-center gap-1.5 border border-dashed border-emerald-600 bg-emerald-950/20 p-2";

const headerNavLabel = (key: string): string =>
  DEFAULT_SITE_SETTINGS.headerNav.find((item) => item.key === key)?.label ?? key;
const workTabLabel = (key: string): string =>
  DEFAULT_SITE_SETTINGS.workTabs.find((item) => item.key === key)?.label ?? key;

const headerNavHref = (key: string): string =>
  HEADER_NAV_HREF[key as SiteHeaderNavKey] ?? "";

function chipClassFor(
  variant: ChipVariant,
  isDragging: boolean,
  isTarget: boolean,
  isFirst: boolean,
): string {
  const base =
    variant === "editor"
      ? "inline-flex items-center gap-1 border border-neutral-700 bg-neutral-800 px-1.5 py-1 text-[11px] text-neutral-200"
      : variant === "preview-header"
        ? "inline-flex items-center gap-1 border border-neutral-800 bg-neutral-900 px-2 py-0.5 text-[11px] text-neutral-400"
        : isFirst
          ? "inline-flex items-center gap-1 border-b-2 border-emerald-600 px-2 pb-1.5 text-[11px] text-emerald-300"
          : "inline-flex items-center gap-1 px-2 pb-1.5 text-[11px] text-neutral-400";
  const dragging = isDragging ? " opacity-40" : "";
  const target = isTarget ? " border-emerald-500" : "";
  return `${base}${dragging}${target}`;
}

function stripClassFor(
  variant: ChipVariant,
  isHovered: boolean,
): string {
  if (variant === "editor") {
    return isHovered
      ? "flex min-h-[2.75rem] flex-wrap items-center gap-1.5 border border-emerald-800 bg-emerald-950/10 p-2"
      : "flex min-h-[2.75rem] flex-wrap items-center gap-1.5 border border-neutral-800 bg-neutral-900/40 p-2";
  }
  if (variant === "preview-header") {
    return isHovered
      ? "flex flex-wrap items-center gap-2 bg-emerald-950/10"
      : "flex flex-wrap items-center gap-2";
  }
  return isHovered
    ? "flex flex-wrap items-end gap-1 border-b border-emerald-800"
    : "flex flex-wrap items-end gap-1 border-b border-neutral-800";
}

function cloneSettings(settings: SiteSettings): SiteSettings {
  return {
    version: SITE_SETTINGS_VERSION,
    siteName: settings.siteName,
    themeDefault: settings.themeDefault,
    headerNav: settings.headerNav.map((item) => ({ ...item })),
    workTabs: settings.workTabs.map((item) => ({ ...item })),
  };
}

function checkLabel(label: string, name: string): string | null {
  const trimmed = label.trim();
  if (trimmed.length === 0) return `「${name}」のラベルを入力してください。`;
  if (trimmed.length > SITE_LABEL_MAX) {
    return `「${name}」のラベルは${SITE_LABEL_MAX}文字以内で入力してください。`;
  }
  return null;
}

function buildPayload(settings: SiteSettings): BuildResult {
  const siteName = settings.siteName.trim();
  if (siteName.length === 0) {
    return { ok: false, message: "サイト名を入力してください。" };
  }
  if (siteName.length > SITE_LABEL_MAX) {
    return {
      ok: false,
      message: `サイト名は${SITE_LABEL_MAX}文字以内で入力してください。`,
    };
  }

  for (const item of settings.headerNav) {
    const message = checkLabel(item.label, headerNavLabel(item.key));
    if (message) return { ok: false, message };
  }
  for (const item of settings.workTabs) {
    const message = checkLabel(item.label, workTabLabel(item.key));
    if (message) return { ok: false, message };
  }

  return {
    ok: true,
    value: {
      version: SITE_SETTINGS_VERSION,
      siteName,
      themeDefault: settings.themeDefault,
      headerNav: settings.headerNav.map((item) => ({
        key: item.key,
        label: item.label.trim(),
        visible: item.visible,
      })),
      workTabs: settings.workTabs.map((item) => ({
        key: item.key,
        label: item.label.trim(),
        visible: item.visible,
      })),
    },
  };
}

function errorMessageFor(status: number, serverError?: string): string {
  if (status === 401) {
    return "ログインの有効期限が切れています。再度サインインしてから保存してください。";
  }
  if (status === 403) {
    return "この画面は管理者のみ利用できます。保存はできませんでした。";
  }
  if (status === 400) {
    return (
      serverError ??
      `入力内容が不正です。サイト名と各ラベル（1〜${SITE_LABEL_MAX}文字）を確認してください。`
    );
  }
  if (status >= 500) {
    return "サーバーでエラーが発生しました。時間をおいてもう一度お試しください。";
  }
  return serverError ?? `保存に失敗しました。(HTTP ${status})`;
}

export function SiteLayoutManager({
  initialSettings,
}: {
  initialSettings: SiteSettings;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState<SiteSettings>(() =>
    cloneSettings(initialSettings),
  );
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [trayTarget, setTrayTarget] = useState<TrayHover | null>(null);
  const [editing, setEditing] = useState<{ list: ListId; key: string } | null>(
    null,
  );

  const saving = status === "saving";

  const apply = (updater: (prev: SiteSettings) => SiteSettings): void => {
    setSettings((prev) => updater(prev));
    setDirty(true);
    setStatus((current) => (current === "saving" ? current : "idle"));
    setMessage(null);
  };

  const updateHeaderNav = (
    updater: (items: SiteHeaderNavItem[]) => SiteHeaderNavItem[],
  ): void => {
    apply((prev) => ({ ...prev, headerNav: updater(prev.headerNav) }));
  };
  const updateWorkTabs = (
    updater: (items: SiteWorkTabItem[]) => SiteWorkTabItem[],
  ): void => {
    apply((prev) => ({ ...prev, workTabs: updater(prev.workTabs) }));
  };

  const lockedKeyOf = (list: ListId): string | null =>
    list === "workTabs" ? LOCKED_WORK_TAB_KEY : null;

  const nameOf = (list: ListId, key: string): string =>
    list === "headerNav" ? headerNavLabel(key) : workTabLabel(key);

  // --- 並べ替え・表示切替 -------------------------------------------------

  const moveToList = (
    list: ListId,
    fromKey: string,
    toKey: string | null,
  ): void => {
    if (list === "headerNav") {
      updateHeaderNav((items) =>
        moveItemToKey(items, fromKey, toKey, { show: true }),
      );
    } else {
      updateWorkTabs((items) =>
        moveItemToKey(items, fromKey, toKey, { show: true }),
      );
    }
  };

  const shiftItem = (list: ListId, key: string, delta: number): void => {
    const shift = <T extends { key: string; visible: boolean }>(
      items: readonly T[],
    ): T[] => {
      const slot = items
        .filter((item) => item.visible)
        .findIndex((item) => item.key === key);
      if (slot < 0) return [...items];
      return moveVisibleTo(items, slot, slot + delta);
    };
    if (list === "headerNav") updateHeaderNav(shift);
    else updateWorkTabs(shift);
  };

  const toggleItem = (list: ListId, key: string, visible: boolean): void => {
    const toggle = <T extends { key: string; visible: boolean }>(
      items: readonly T[],
    ): T[] => {
      const index = items.findIndex((item) => item.key === key);
      if (index < 0) return [...items];
      return setVisible(items, index, visible);
    };
    if (list === "headerNav") updateHeaderNav(toggle);
    else updateWorkTabs(toggle);
  };

  const updateLabel = (list: ListId, key: string, label: string): void => {
    const rename = <T extends { key: string; label: string }>(
      items: readonly T[],
    ): T[] =>
      items.map((item) => (item.key === key ? { ...item, label } : item));
    if (list === "headerNav") updateHeaderNav(rename);
    else updateWorkTabs(rename);
  };

  // --- ドラッグ&ドロップ -------------------------------------------------

  const canAccept = (list: ListId): boolean =>
    drag !== null && drag.list === list;

  const endDrag = (): void => {
    setDrag(null);
    setDropTarget(null);
    setTrayTarget(null);
  };

  const startDrag =
    (list: ListId, key: string) =>
    (event: DragEvent<HTMLElement>): void => {
      setDrag({ list, key });
      setDropTarget(null);
      setTrayTarget(null);
      event.dataTransfer.effectAllowed = "move";
      // Firefox は setData しないとドラッグが開始されない
      event.dataTransfer.setData("text/plain", key);
    };

  const onChipDragOver =
    (list: ListId, key: string) =>
    (event: DragEvent<HTMLElement>): void => {
      if (!canAccept(list)) return;
      event.stopPropagation();
      if (drag?.key === key) {
        setDropTarget(null);
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setTrayTarget(null);
      setDropTarget((prev) =>
        prev && prev.list === list && prev.key === key ? prev : { list, key },
      );
    };

  const onStripDragOver =
    (list: ListId) =>
    (event: DragEvent<HTMLElement>): void => {
      if (!canAccept(list)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setTrayTarget(null);
      setDropTarget((prev) =>
        prev && prev.list === list && prev.key === null
          ? prev
          : { list, key: null },
      );
    };

  const onDropAt =
    (list: ListId, targetKey: string | null) =>
    (event: DragEvent<HTMLElement>): void => {
      if (!canAccept(list)) return;
      event.preventDefault();
      event.stopPropagation();
      const current = drag;
      endDrag();
      if (!current || current.list !== list) return;
      if (current.key === targetKey) return;
      moveToList(list, current.key, targetKey);
    };

  const onTrayDragOver =
    (list: ListId) =>
    (event: DragEvent<HTMLElement>): void => {
      if (!canAccept(list)) return;
      if (lockedKeyOf(list) === drag?.key) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropTarget(null);
      setTrayTarget((prev) => (prev === list ? prev : list));
    };

  const onTrayDrop =
    (list: ListId) =>
    (event: DragEvent<HTMLElement>): void => {
      event.preventDefault();
      event.stopPropagation();
      const current = drag;
      endDrag();
      if (!current || current.list !== list) return;
      if (lockedKeyOf(list) === current.key) return;
      toggleItem(list, current.key, false);
    };

  /** プレビュー内の共通ドロップ領域(ヘッダー/タブどちらのドラッグも受ける) */
  const onPreviewTrayDragOver = (event: DragEvent<HTMLElement>): void => {
    if (!drag) return;
    if (drag.key === lockedKeyOf(drag.list)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTarget(null);
    setTrayTarget((prev) => (prev === "preview" ? prev : "preview"));
  };

  const onPreviewTrayDrop = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    const current = drag;
    endDrag();
    if (!current) return;
    if (current.key === lockedKeyOf(current.list)) return;
    toggleItem(current.list, current.key, false);
  };

  // --- 描画: 表示中チップの帯 --------------------------------------------

  const renderStrip = (
    list: ListId,
    items: readonly ChipItem[],
    variant: ChipVariant,
  ): ReactElement => {
    const dragKey = drag && drag.list === list ? drag.key : null;
    const dragSlot = dragKey
      ? items.findIndex((item) => item.key === dragKey)
      : -1;
    const lockedKey = lockedKeyOf(list);
    const hoveringBackground =
      canAccept(list) &&
      dropTarget !== null &&
      dropTarget.list === list &&
      dropTarget.key === null;

    return (
      <div
        role="list"
        aria-label={
          list === "headerNav" ? "表示中のヘッダーナビ" : "表示中の作品タブ"
        }
        onDragOver={onStripDragOver(list)}
        onDrop={onDropAt(list, null)}
        className={stripClassFor(variant, hoveringBackground)}
      >
        {items.length === 0 ? (
          <span aria-hidden="true" className="text-[10px] text-neutral-500">
            （表示中の項目なし。下の破線エリアからドラッグで戻せます）
          </span>
        ) : null}
        {items.map((item, slot) => {
          const isDragging = dragKey === item.key;
          const isTarget =
            canAccept(list) &&
            dropTarget !== null &&
            dropTarget.list === list &&
            dropTarget.key === item.key;
          const showBefore = isTarget && dragSlot > -1 && dragSlot > slot;
          // 非表示トレイからのドラッグは「対象チップの直後」に入るので後ろ側に出す
          const showAfter =
            isTarget && (dragSlot === -1 || (dragSlot > -1 && dragSlot < slot));
          const isLocked = lockedKey === item.key;
          const isEditing =
            editing !== null && editing.list === list && editing.key === item.key;
          const label = item.label.trim() || nameOf(list, item.key);

          return (
            <div key={item.key} role="listitem" className="flex items-center">
              {showBefore ? (
                <span className={indicatorClass} aria-hidden="true" />
              ) : null}
              <div
                draggable={!isEditing}
                onDragStart={startDrag(list, item.key)}
                onDragEnd={endDrag}
                onDragOver={onChipDragOver(list, item.key)}
                onDrop={onDropAt(list, item.key)}
                title={
                  (list === "headerNav"
                    ? `${headerNavHref(item.key)} — `
                    : "") + `${label}：ドラッグで並べ替え`
                }
                className={chipClassFor(variant, isDragging, isTarget, slot === 0)}
              >
                {variant === "editor" ? (
                  <span
                    aria-hidden="true"
                    className="cursor-grab select-none text-[10px] text-neutral-500"
                  >
                    ⠿
                  </span>
                ) : null}

                {isEditing && variant === "editor" ? (
                  <input
                    autoFocus
                    type="text"
                    value={item.label}
                    maxLength={SITE_LABEL_MAX}
                    aria-label={`${label}のラベル`}
                    onChange={(event) =>
                      updateLabel(list, item.key, event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === "Escape") {
                        setEditing(null);
                      }
                    }}
                    onBlur={() => setEditing(null)}
                    className="w-28 border border-emerald-700 bg-neutral-900 px-1 py-0.5 text-[11px] text-neutral-100 outline-none"
                  />
                ) : (
                  <span className={item.visible ? "" : "opacity-60"}>
                    {label}
                  </span>
                )}

                {isLocked ? (
                  <span
                    aria-hidden="true"
                    title="本文タブは常に表示されます"
                    className="text-[10px]"
                  >
                    🔒
                  </span>
                ) : null}

                {variant === "editor" ? (
                  <>
                    <button
                      type="button"
                      aria-label={`${label}のラベルを編集`}
                      title="ラベルを編集"
                      onClick={() =>
                        setEditing((prev) =>
                          prev && prev.list === list && prev.key === item.key
                            ? null
                            : { list, key: item.key },
                        )
                      }
                      className={miniButtonClass}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      aria-label={`${label}を左へ移動`}
                      title="左へ移動"
                      disabled={slot === 0}
                      onClick={() => shiftItem(list, item.key, -1)}
                      className={miniButtonClass}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label={`${label}を右へ移動`}
                      title="右へ移動"
                      disabled={slot === items.length - 1}
                      onClick={() => shiftItem(list, item.key, 1)}
                      className={miniButtonClass}
                    >
                      →
                    </button>
                    <button
                      type="button"
                      aria-label={
                        isLocked
                          ? `${label}は常に表示されます`
                          : `${label}を非表示にする`
                      }
                      title={isLocked ? "本文タブは常に表示されます" : "非表示にする"}
                      disabled={isLocked}
                      onClick={() => toggleItem(list, item.key, false)}
                      className={miniButtonClass}
                    >
                      ◉
                    </button>
                  </>
                ) : null}
              </div>
              {showAfter ? (
                <span className={indicatorClass} aria-hidden="true" />
              ) : null}
            </div>
          );
        })}
        {hoveringBackground ? (
          <span className={indicatorClass} aria-hidden="true" />
        ) : null}
      </div>
    );
  };

  // --- 描画: 非表示トレイ ------------------------------------------------

  const renderTray = (list: ListId, items: readonly ChipItem[]): ReactElement => {
    const hidden = items.filter((item) => !item.visible);
    const lockedKey = lockedKeyOf(list);
    const hovering =
      canAccept(list) && drag?.key !== lockedKey && trayTarget === list;

    return (
      <div
        role="list"
        aria-label="非表示の項目"
        onDragOver={onTrayDragOver(list)}
        onDrop={onTrayDrop(list)}
        className={hovering ? trayActiveClass : trayClass}
      >
        <span
          aria-hidden="true"
          className="text-[10px] uppercase tracking-wider text-neutral-500"
        >
          非表示
        </span>
        {hidden.length === 0 ? (
          <span aria-hidden="true" className="text-[10px] text-neutral-500">
            ドラッグしてここに置くと非表示になります
          </span>
        ) : null}
        {hidden.map((item) => {
          const label = item.label.trim() || nameOf(list, item.key);
          const isLocked = lockedKey === item.key;
          return (
            <div
              key={item.key}
              role="listitem"
              draggable
              onDragStart={startDrag(list, item.key)}
              onDragEnd={endDrag}
              title={`${label}：ドラッグで表示中エリアへ戻す`}
              className="inline-flex items-center gap-1 border border-neutral-800 bg-neutral-900 px-1.5 py-1 text-[11px] text-neutral-500"
            >
              <span>{label}</span>
              {isLocked ? (
                <span aria-hidden="true" title="本文タブは常に表示されます">
                  🔒
                </span>
              ) : null}
              <button
                type="button"
                aria-label={`${label}を表示にする`}
                title="表示にする"
                onClick={() => toggleItem(list, item.key, true)}
                className={miniButtonClass}
              >
                ○
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  // --- 保存系 ------------------------------------------------------------

  const save = async (): Promise<void> => {
    if (saving) return;
    const built = buildPayload(settings);
    if (!built.ok) {
      setStatus("error");
      setMessage(built.message);
      return;
    }

    setStatus("saving");
    setMessage(null);
    try {
      const res = await fetch("/api/site-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(built.value),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setStatus("error");
        setMessage(errorMessageFor(res.status, data?.error));
        return;
      }

      const data = (await res.json().catch(() => null)) as {
        settings?: SiteSettings;
      } | null;
      setSettings(cloneSettings(data?.settings ?? built.value));
      setDirty(false);
      setStatus("saved");
      setMessage(null);
      setEditing(null);
      router.refresh();
    } catch {
      setStatus("error");
      setMessage(
        "通信に失敗しました。ネットワーク接続を確認して、もう一度お試しください。",
      );
    }
  };

  const resetToDefault = (): void => {
    setSettings(cloneSettings(DEFAULT_SITE_SETTINGS));
    setDirty(true);
    setStatus("idle");
    setMessage(null);
    setEditing(null);
  };

  const editorHeaderNav = settings.headerNav.filter((item) => item.visible);
  const editorWorkTabs = settings.workTabs.filter((item) => item.visible);
  const previewNav = visibleHeaderNav(settings);
  const previewTabs = visibleWorkTabs(settings);
  const previewSiteName = settings.siteName.trim() || "（サイト名未入力）";

  return (
    <div className="space-y-4">
      <p className="border border-neutral-800 bg-neutral-900/40 px-3 py-2 text-[11px] text-neutral-400">
        チップを<strong className="font-semibold text-neutral-200">ドラッグ</strong>
        すると並べ替え、破線の「非表示」エリアへドロップすると非表示になります。タッチ端末やキーボードでは、各チップの
        ← → と ◉ ボタンで操作できます。
      </p>

      <section className={sectionClass}>
        <h2 className="text-xs font-semibold text-neutral-200">
          ヘッダーとテーマ
        </h2>
        <p className={hintClass}>
          サイト名と、ヘッダーに並べるナビゲーションを設定します。
        </p>

        <div className="mt-3 space-y-4">
          <div>
            <label className="block text-[11px] text-neutral-500">
              サイト名（1〜{SITE_LABEL_MAX}文字）
              <input
                type="text"
                value={settings.siteName}
                maxLength={SITE_LABEL_MAX}
                onChange={(event) =>
                  apply((prev) => ({ ...prev, siteName: event.target.value }))
                }
                className={inputClass}
                placeholder="Novellm"
              />
            </label>
            <p className="mt-1 text-right text-[10px] text-neutral-500">
              {settings.siteName.length} / {SITE_LABEL_MAX}
            </p>
          </div>

          <div>
            <p className="text-[11px] text-neutral-500">既定テーマ</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {SITE_THEME_DEFAULTS.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={settings.themeDefault === theme}
                  onClick={() =>
                    apply((prev) => ({ ...prev, themeDefault: theme }))
                  }
                  className={
                    settings.themeDefault === theme
                      ? activeSegmentClass
                      : segmentClass
                  }
                >
                  {THEME_LABEL[theme]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-neutral-500">
              初回訪問時の着せ替えテーマです。読者がヘッダーの着せ替えで上書きできます。
            </p>
          </div>

          <div>
            <p className="text-[11px] text-neutral-500">
              ヘッダーナビ（表示中・左から順にヘッダーへ表示）
            </p>
            <div className="mt-1.5">
              {renderStrip("headerNav", editorHeaderNav, "editor")}
              {renderTray("headerNav", settings.headerNav)}
            </div>
          </div>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className="text-xs font-semibold text-neutral-200">
          作品ページのタブ
        </h2>
        <p className={hintClass}>
          作品ページ上部に並ぶタブの表示・順序・ラベルを設定します。
        </p>
        <div className="mt-3">
          {renderStrip("workTabs", editorWorkTabs, "editor")}
          {renderTray("workTabs", settings.workTabs)}
        </div>
        <p className="mt-2 border border-neutral-800 bg-neutral-900/40 px-2.5 py-1.5 text-[10px] text-neutral-500">
          🔒「本文」タブは常に表示されます（並べ替えはできますが、非表示にはできません）。すべて非表示にした場合も本文タブが残ります。
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className="text-xs font-semibold text-neutral-200">プレビュー</h2>
        <p className={hintClass}>
          入力中の内容がそのまま反映されます。プレビュー内のチップもドラッグで並べ替えできます。
        </p>

        <div className="mt-3 border border-neutral-800 bg-neutral-950 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-bold text-neutral-100">
              {previewSiteName}
            </span>
            {renderStrip("headerNav", previewNav, "preview-header")}
            <span className="ml-auto text-[10px] text-neutral-500">
              テーマ: {THEME_LABEL[settings.themeDefault]}
            </span>
          </div>
        </div>

        <div className="mt-3 border border-neutral-800 bg-neutral-950 px-4 py-3">
          <p className="text-[10px] text-neutral-500">作品ページのタブ</p>
          <div className="mt-2">
            {renderStrip("workTabs", previewTabs, "preview-tabs")}
          </div>
        </div>

        <div
          onDragOver={onPreviewTrayDragOver}
          onDrop={onPreviewTrayDrop}
          className={trayTarget === "preview" ? trayActiveClass : trayClass}
        >
          <span className="text-[10px] uppercase tracking-wider text-neutral-500">
            非表示
          </span>
          <span className="text-[10px] text-neutral-500">
            帯やプレビューのチップをここにドロップすると非表示になります
          </span>
        </div>
      </section>

      {status === "error" && message ? (
        <p
          role="alert"
          className="border border-red-900/40 bg-red-950/20 px-3 py-2 text-[11px] text-red-400"
        >
          {message}
        </p>
      ) : null}
      {status === "saved" ? (
        <p
          role="status"
          className="border border-emerald-900/40 bg-emerald-950/20 px-3 py-2 text-[11px] text-emerald-400"
        >
          サイトレイアウトを保存しました。
        </p>
      ) : null}

      <p className="text-[10px] text-neutral-500">
        「初期に戻す」は入力内容を既定値に戻すだけで、保存するまでサイトには反映されません。
      </p>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-neutral-800 bg-neutral-950/90 py-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className={primaryButtonClass}
        >
          {saving ? "保存中…" : "保存"}
        </button>
        <button
          type="button"
          onClick={resetToDefault}
          disabled={saving}
          className={secondaryButtonClass}
        >
          初期に戻す
        </button>
        {dirty ? (
          <span className="text-[10px] text-neutral-500">
            未保存の変更があります
          </span>
        ) : null}
      </div>
    </div>
  );
}
