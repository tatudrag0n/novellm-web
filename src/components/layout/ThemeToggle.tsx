"use client";

import { useSyncExternalStore } from "react";
import {
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  parseThemeValue,
  type ThemeValue,
} from "@/lib/theme";

const THEME_CHANGE_EVENT = "novellm-themechange";

function readStoredTheme(): ThemeValue | null {
  try {
    return parseThemeValue(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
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

function applyTheme(theme: ThemeValue) {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 保存できない環境でも、現在の表示だけは切り替えられるようにする
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function ThemeToggle() {
  const storedTheme = useSyncExternalStore(subscribe, readStoredTheme, () => null);
  // 未選択時は CSS の既定（ダーク）に合わせる
  const activeTheme: ThemeValue = storedTheme ?? "dark";
  const options = [
    { value: "light", label: "ライト" },
    { value: "dark", label: "ダーク" },
  ] as const;

  return (
    <div className="flex shrink-0 items-center gap-1 border border-neutral-700 bg-neutral-900/90 p-1 text-xs">
      <span className="hidden whitespace-nowrap px-1 text-neutral-400 sm:inline">テーマ</span>
      {options.map((opt) => {
        const selected = activeTheme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-label={`${opt.label}テーマに切り替え`}
            aria-pressed={selected}
            onClick={() => applyTheme(opt.value)}
            className={`whitespace-nowrap px-2.5 py-2 leading-none transition-colors ${
              selected
                ? "bg-emerald-600 text-white"
                : "text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
