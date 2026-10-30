export const THEME_STORAGE_KEY = "novellm-theme";
export const THEME_ATTRIBUTE = "data-theme";

export const THEME_VALUES = ["dark", "light"] as const;
export type ThemeValue = (typeof THEME_VALUES)[number];

export function parseThemeValue(value: string | null | undefined): ThemeValue | null {
  return value === "dark" || value === "light" ? value : null;
}

export function getThemeBootstrapScript(): string {
  return `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark"){document.documentElement.setAttribute("${THEME_ATTRIBUTE}",t);}}catch(e){}})();`;
}
