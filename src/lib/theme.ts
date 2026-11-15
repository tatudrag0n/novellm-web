export const THEME_STORAGE_KEY = "novellm-theme";
export const THEME_ATTRIBUTE = "data-theme";

export const THEME_VALUES = ["dark", "light"] as const;
export type ThemeValue = (typeof THEME_VALUES)[number];

/**
 * サイト既定テーマ(管理画面のサイト設定で選ぶ値)。
 * "system" は属性を付けず CSS の既定に任せる = この機能が入る前と同じ見え方になる。
 * `SiteSettings["themeDefault"]` と同じ値域だが、zod をクライアントバンドルへ
 * 引き込まないよう、ここでは site-settings に依存させない。
 */
export type ThemeDefault = ThemeValue | "system";

export function parseThemeValue(value: string | null | undefined): ThemeValue | null {
  return value === "dark" || value === "light" ? value : null;
}

/**
 * 初回描画前にテーマを確定させるためのインラインスクリプト。
 *
 * 優先順位: ユーザーが選んだテーマ(localStorage) > サイト既定テーマ > CSS の既定。
 * 第1引数を省略した場合は従来とまったく同じ文字列を返す（ThemeToggle の保存値が無い
 * 初回訪問時は何もせず、CSS の既定＝ダークのまま）。
 */
export function getThemeBootstrapScript(defaultTheme: ThemeDefault = "system"): string {
  // "system" はデータ属性にできないので、その場合はフォールバックを足さない
  const fallback = parseThemeValue(defaultTheme);
  const fallbackScript = fallback
    ? `else{document.documentElement.setAttribute("${THEME_ATTRIBUTE}","${fallback}");}`
    : "";
  return `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark"){document.documentElement.setAttribute("${THEME_ATTRIBUTE}",t);}${fallbackScript}}catch(e){}})();`;
}
