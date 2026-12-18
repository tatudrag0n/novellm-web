"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  BETA_THEME_VALUE,
  DEFAULT_FONT,
  DEFAULT_THEME,
  FONT_ATTRIBUTE,
  FONT_OPTIONS,
  FONT_STORAGE_KEY,
  THEME_ATTRIBUTE,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  parseFontValue,
  parseThemeValue,
  webFontCssUrl,
  type FontValue,
  type ThemeValue,
} from "@/lib/theme";

const THEME_CHANGE_EVENT = "novellm-themechange";

/** サーバー判定済みのベータテスターかどうか（bootstrap が data-beta-tester に埋める） */
function readBetaTester(): boolean {
  return document.documentElement.getAttribute("data-beta-tester") === "1";
}

function readActiveTheme(): ThemeValue {
  try {
    const stored = parseThemeValue(localStorage.getItem(THEME_STORAGE_KEY));
    // 限定テーマは対象外の端末では選択中として扱わない（bootstrap でも適用されない）
    if (stored && (stored !== BETA_THEME_VALUE || readBetaTester())) return stored;
  } catch {
    // 保存値が読めない環境では属性側（サイト既定）へフォールバックする
  }
  return (
    parseThemeValue(document.documentElement.getAttribute(THEME_ATTRIBUTE)) ??
    DEFAULT_THEME
  );
}

function readActiveFont(): FontValue {
  try {
    return parseFontValue(localStorage.getItem(FONT_STORAGE_KEY)) ?? DEFAULT_FONT;
  } catch {
    return DEFAULT_FONT;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}

/**
 * テーマ・フォント切替の瞬間だけ html に theme-animating を付け、
 * 色の遷移をなめらかにする。初回描画と reduced-motion ではアニメーションしない。
 */
function withThemeTransition(apply: () => void) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    apply();
    return;
  }
  const root = document.documentElement;
  root.classList.add("theme-animating");
  // 遷移定義を先に確定させてから値を変える
  void root.offsetWidth;
  apply();
  window.setTimeout(() => root.classList.remove("theme-animating"), 420);
}

function applyTheme(theme: ThemeValue) {
  const preset = THEME_PRESETS.find((item) => item.value === theme);
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  if (preset) {
    // bootstrap が付けた inline 背景色も追従させる（CSS より inline が優先されるため）
    document.documentElement.style.backgroundColor = preset.background;
    document.documentElement.style.colorScheme = preset.scheme;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 保存できない環境でも、現在の表示だけは切り替えられるようにする
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** Web フォントは選んだ分だけ Google Fonts から読み込む（読み込み済みなら何もしない） */
function ensureWebFontLoaded(font: FontValue) {
  const cssUrl = webFontCssUrl(font);
  if (!cssUrl) return;
  if (document.querySelector(`link[data-novellm-webfont="${font}"]`)) return;
  if (!document.querySelector('link[rel="preconnect"][href="https://fonts.gstatic.com"]')) {
    const preconnect = document.createElement("link");
    preconnect.rel = "preconnect";
    preconnect.href = "https://fonts.gstatic.com";
    preconnect.crossOrigin = "anonymous";
    document.head.appendChild(preconnect);
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = cssUrl;
  link.setAttribute("data-novellm-webfont", font);
  document.head.appendChild(link);
}

function applyFont(font: FontValue) {
  ensureWebFontLoaded(font);
  document.documentElement.setAttribute(FONT_ATTRIBUTE, font);
  try {
    localStorage.setItem(FONT_STORAGE_KEY, font);
  } catch {
    // 保存できない環境でも、現在の表示だけは切り替えられるようにする
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/**
 * サイト全体の着せ替えピッカー。
 * テーマプリセット（色味）とフォントを独立に選べ、選んだ瞬間に反映して保存する。
 */
export function ThemeToggle() {
  const activeTheme = useSyncExternalStore(subscribe, readActiveTheme, () => DEFAULT_THEME);
  const betaTester = useSyncExternalStore(subscribe, readBetaTester, () => false);
  const activeFont = useSyncExternalStore(subscribe, readActiveFont, () => DEFAULT_FONT);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activePreset =
    THEME_PRESETS.find((preset) => preset.value === activeTheme) ?? THEME_PRESETS[0];

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`着せ替え（現在: ${activePreset.label}）`}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-1.5 border border-neutral-700 bg-neutral-900/90 px-2.5 py-2 text-xs leading-none text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
      >
        <span
          aria-hidden
          className="inline-block h-3.5 w-3.5 shrink-0 border border-neutral-600"
          style={{
            background: `linear-gradient(135deg, ${activePreset.background} 55%, ${activePreset.accent} 55%)`,
          }}
        />
        <span className="whitespace-nowrap">着せ替え</span>
        <span
          aria-hidden
          data-open={open}
          className="motion-chevron text-[9px] text-neutral-500"
        >
          ▼
        </span>
      </button>

      {open ? (
        <div className="motion-pop absolute right-0 top-full z-50 mt-1 w-[min(88vw,20rem)] border border-neutral-700 bg-neutral-950 p-3 shadow-lg">
          <p className="text-[11px] font-semibold text-neutral-300">テーマ</p>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {THEME_PRESETS.map((preset) => {
              const selected = activeTheme === preset.value;
              const locked = preset.value === BETA_THEME_VALUE && !betaTester;
              return (
                <button
                  key={preset.value}
                  type="button"
                  disabled={locked}
                  aria-label={
                    locked
                      ? `${preset.label}テーマ（ベータテスター限定）`
                      : `${preset.label}テーマに切り替え`
                  }
                  aria-pressed={selected}
                  onClick={() => {
                    if (!locked) withThemeTransition(() => applyTheme(preset.value));
                  }}
                  className={`border p-1.5 text-left transition-colors ${
                    locked
                      ? "cursor-not-allowed border-neutral-800 opacity-60"
                      : selected
                        ? "border-emerald-600 bg-neutral-900"
                        : "border-neutral-800 hover:border-neutral-600 hover:bg-neutral-900"
                  }`}
                >
                  <span
                    aria-hidden
                    className="block h-8 w-full border border-neutral-700"
                    style={{
                      background: `linear-gradient(135deg, ${preset.background} 55%, ${preset.accent} 55%)`,
                    }}
                  />
                  <span className="mt-1 block text-[11px] leading-none text-neutral-200">
                    {preset.label}
                    {selected && activeTheme === "soutei" ? (
                      <span
                        aria-hidden
                        className="ml-1 inline-block bg-[#b33a2b] px-0.5 text-[9px] leading-tight text-white"
                      >
                        選
                      </span>
                    ) : selected ? (
                      <span className="text-emerald-400"> ●</span>
                    ) : null}
                  </span>
                  {preset.value === BETA_THEME_VALUE ? (
                    <span className="mt-1 block text-[9px] leading-none text-neutral-500">
                      {locked ? "🔒 ベータテスター限定" : "ベータテスター限定"}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-[11px] font-semibold text-neutral-300">フォント</p>
          {(
            [
              { group: "device", heading: "端末のフォント" },
              { group: "web", heading: "Webフォント" },
            ] as const
          ).map(({ group, heading }) => (
            <div key={group}>
              <p className="mt-2 text-[10px] text-neutral-500">{heading}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {FONT_OPTIONS.filter((option) => option.group === group).map(
                  (option) => {
                    const selected = activeFont === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={`${option.label}フォントに切り替え`}
                        aria-pressed={selected}
                        onClick={() => withThemeTransition(() => applyFont(option.value))}
                        className={`whitespace-nowrap border px-2 py-2 text-xs leading-none transition-colors ${
                          selected
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-neutral-800 text-neutral-300 hover:bg-neutral-900 hover:text-neutral-100"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          ))}
          <p className="mt-2 text-[10px] leading-relaxed text-neutral-500">
            Webフォントは選んだ分だけ読み込みます。選択はこの端末に保存され、次回もそのまま表示されます。
          </p>
        </div>
      ) : null}
    </div>
  );
}
