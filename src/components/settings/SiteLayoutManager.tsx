"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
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
  type SiteWorkTabKey,
} from "@/lib/site-settings/types";

type SaveStatus = "idle" | "saving" | "saved" | "error";

type BuildResult =
  | { ok: true; value: SiteSettings }
  | { ok: false; message: string };

const THEME_LABEL: Record<SiteThemeDefault, string> = {
  dark: "ダーク",
  light: "ライト",
  system: "システム",
};

const inputClass =
  "mt-1 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";
const rowInputClass =
  "min-w-0 flex-1 border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs text-neutral-100 outline-none transition-colors focus:border-emerald-600";
const iconButtonClass =
  "border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 transition-colors hover:bg-neutral-800 disabled:opacity-30";
const primaryButtonClass =
  "border border-emerald-700 bg-emerald-900/40 px-4 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/70 disabled:opacity-50";
const secondaryButtonClass =
  "border border-neutral-700 px-4 py-2 text-xs text-neutral-300 transition-colors hover:bg-neutral-800 disabled:opacity-50";
const segmentClass =
  "border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 transition-colors hover:bg-neutral-800";
const activeSegmentClass =
  "border border-emerald-700 bg-emerald-900/40 px-3 py-1.5 text-xs text-emerald-200";
const rowClass =
  "flex flex-wrap items-center gap-2 border border-neutral-800 bg-neutral-900/40 px-2 py-1.5";

const headerNavLabel = (key: SiteHeaderNavKey): string =>
  DEFAULT_SITE_SETTINGS.headerNav.find((item) => item.key === key)?.label ?? key;
const workTabLabel = (key: SiteWorkTabKey): string =>
  DEFAULT_SITE_SETTINGS.workTabs.find((item) => item.key === key)?.label ?? key;

function cloneSettings(settings: SiteSettings): SiteSettings {
  return {
    version: SITE_SETTINGS_VERSION,
    siteName: settings.siteName,
    themeDefault: settings.themeDefault,
    headerNav: settings.headerNav.map((item) => ({ ...item })),
    workTabs: settings.workTabs.map((item) => ({ ...item })),
  };
}

function moveItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const tmp = next[index];
  next[index] = next[target];
  next[target] = tmp;
  return next;
}

function checkLabel<K extends string>(
  label: string,
  nameOf: (key: K) => string,
  key: K,
): string | null {
  const trimmed = label.trim();
  if (trimmed.length === 0) {
    return `「${nameOf(key)}」のラベルを入力してください。`;
  }
  if (trimmed.length > SITE_LABEL_MAX) {
    return `「${nameOf(key)}」のラベルは${SITE_LABEL_MAX}文字以内で入力してください。`;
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
    const message = checkLabel(item.label, headerNavLabel, item.key);
    if (message) return { ok: false, message };
  }
  for (const item of settings.workTabs) {
    const message = checkLabel(item.label, workTabLabel, item.key);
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

  const saving = status === "saving";

  const apply = (updater: (prev: SiteSettings) => SiteSettings): void => {
    setSettings((prev) => updater(prev));
    setDirty(true);
    setStatus((current) => (current === "saving" ? current : "idle"));
    setMessage(null);
  };

  const updateHeaderNav = (
    index: number,
    patch: Partial<SiteHeaderNavItem>,
  ): void => {
    apply((prev) => ({
      ...prev,
      headerNav: prev.headerNav.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));
  };

  const updateWorkTab = (
    index: number,
    patch: Partial<SiteWorkTabItem>,
  ): void => {
    apply((prev) => ({
      ...prev,
      workTabs: prev.workTabs.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));
  };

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
  };

  const previewNav = visibleHeaderNav(settings);
  const previewTabs = visibleWorkTabs(settings);
  const previewSiteName = settings.siteName.trim() || "（サイト名未入力）";

  return (
    <div className="space-y-4">
      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <h2 className="text-xs font-semibold text-neutral-200">
          ヘッダーとテーマ
        </h2>
        <p className="mt-1 text-[11px] text-neutral-500">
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
            <p className="mt-1 text-right text-[10px] text-neutral-600">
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
            <p className="mt-1 text-[10px] text-neutral-600">
              初回訪問時のテーマです。読者がヘッダーの切り替えで上書きできます。
            </p>
          </div>

          <div>
            <p className="text-[11px] text-neutral-500">
              ヘッダーナビ項目（表示するものだけ並び順どおりに表示）
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {settings.headerNav.map((item, index) => (
                <li key={item.key} className={rowClass}>
                  <span className="w-20 shrink-0 text-[10px] text-neutral-600">
                    {HEADER_NAV_HREF[item.key]}
                  </span>
                  <input
                    type="text"
                    value={item.label}
                    maxLength={SITE_LABEL_MAX}
                    aria-label={`${headerNavLabel(item.key)}のラベル`}
                    onChange={(event) =>
                      updateHeaderNav(index, { label: event.target.value })
                    }
                    className={rowInputClass}
                    placeholder={headerNavLabel(item.key)}
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                    <input
                      type="checkbox"
                      checked={item.visible}
                      onChange={(event) =>
                        updateHeaderNav(index, { visible: event.target.checked })
                      }
                      className="h-3 w-3 accent-emerald-600"
                    />
                    表示
                  </label>
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="上へ移動"
                      disabled={index === 0}
                      onClick={() =>
                        apply((prev) => ({
                          ...prev,
                          headerNav: moveItem(prev.headerNav, index, -1),
                        }))
                      }
                      className={iconButtonClass}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="下へ移動"
                      disabled={index === settings.headerNav.length - 1}
                      onClick={() =>
                        apply((prev) => ({
                          ...prev,
                          headerNav: moveItem(prev.headerNav, index, 1),
                        }))
                      }
                      className={iconButtonClass}
                    >
                      ↓
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <h2 className="text-xs font-semibold text-neutral-200">
          作品ページのタブ
        </h2>
        <p className="mt-1 text-[11px] text-neutral-500">
          作品ページ上部に並ぶタブのラベル・表示・順序を設定します。
        </p>
        <ul className="mt-3 space-y-1.5">
          {settings.workTabs.map((item, index) => (
            <li key={item.key} className={rowClass}>
              <span className="w-20 shrink-0 text-[10px] text-neutral-600">
                {item.key}
              </span>
              <input
                type="text"
                value={item.label}
                maxLength={SITE_LABEL_MAX}
                aria-label={`${workTabLabel(item.key)}のラベル`}
                onChange={(event) =>
                  updateWorkTab(index, { label: event.target.value })
                }
                className={rowInputClass}
                placeholder={workTabLabel(item.key)}
              />
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                <input
                  type="checkbox"
                  checked={item.visible}
                  onChange={(event) =>
                    updateWorkTab(index, { visible: event.target.checked })
                  }
                  className="h-3 w-3 accent-emerald-600"
                />
                表示
              </label>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  aria-label="上へ移動"
                  disabled={index === 0}
                  onClick={() =>
                    apply((prev) => ({
                      ...prev,
                      workTabs: moveItem(prev.workTabs, index, -1),
                    }))
                  }
                  className={iconButtonClass}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="下へ移動"
                  disabled={index === settings.workTabs.length - 1}
                  onClick={() =>
                    apply((prev) => ({
                      ...prev,
                      workTabs: moveItem(prev.workTabs, index, 1),
                    }))
                  }
                  className={iconButtonClass}
                >
                  ↓
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 border border-neutral-800 bg-neutral-900/40 px-2.5 py-1.5 text-[10px] text-neutral-500">
          すべてのタブを非表示にしても、本文タブだけは常に表示されます。
        </p>
      </section>

      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <h2 className="text-xs font-semibold text-neutral-200">プレビュー</h2>
        <p className="mt-1 text-[11px] text-neutral-500">
          入力中の内容がそのまま反映されます（保存前でも確認できます）。
        </p>

        <div className="mt-3 border border-neutral-800 bg-neutral-950 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-bold text-neutral-100">
              {previewSiteName}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
              {previewNav.length === 0 ? (
                <span className="text-neutral-600">
                  （表示中のナビはありません）
                </span>
              ) : (
                previewNav.map((item) => (
                  <span
                    key={item.key}
                    className="border border-neutral-800 px-2 py-0.5"
                  >
                    {item.label.trim() || headerNavLabel(item.key)}
                  </span>
                ))
              )}
            </div>
            <span className="ml-auto text-[10px] text-neutral-600">
              テーマ: {THEME_LABEL[settings.themeDefault]}
            </span>
          </div>
        </div>

        <div className="mt-3 border border-neutral-800 bg-neutral-950 px-4 py-3">
          <p className="text-[10px] text-neutral-600">作品ページのタブ</p>
          <div className="mt-2 flex flex-wrap items-end gap-1 border-b border-neutral-800">
            {previewTabs.map((item, index) => (
              <span
                key={item.key}
                className={
                  index === 0
                    ? "border-b-2 border-emerald-600 px-2 pb-1.5 text-[11px] text-emerald-300"
                    : "px-2 pb-1.5 text-[11px] text-neutral-400"
                }
              >
                {item.label.trim() || workTabLabel(item.key)}
              </span>
            ))}
          </div>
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

      <p className="text-[10px] text-neutral-600">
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
