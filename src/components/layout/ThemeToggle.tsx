"use client";

import { useEffect, useState } from "react";
import {
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  parseThemeValue,
  type ThemeValue,
} from "@/lib/theme";

function readStoredTheme(): ThemeValue | null {
  try {
    return parseThemeValue(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function applyTheme(theme: ThemeValue) {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 保存できない環境でも、現在の表示だけは切り替えられるようにする
  }
}

export function ThemeToggle() {
  const [activeTheme, setActiveTheme] = useState<ThemeValue | null>(null);
  const options = [
    { value: "light", label: "ライト" },
    { value: "dark", label: "ダーク" },
  ] as const;

  useEffect(() => {
    setActiveTheme(readStoredTheme());
  }, []);

  return (
    <div className="flex items-center gap-1 rounded-md border border-neutral-700 bg-neutral-900/90 p-1 text-xs">
      <span className="px-1 text-neutral-400">テーマ</span>
      {options.map((opt) => {
        const selected = activeTheme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-label={`${opt.label}テーマに切り替え`}
            aria-pressed={selected}
            onClick={() => {
              applyTheme(opt.value);
              setActiveTheme(opt.value);
            }}
            className={`rounded-md px-2.5 py-1.5 leading-none transition-colors ${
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
