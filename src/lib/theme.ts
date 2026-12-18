export const THEME_STORAGE_KEY = "novellm-theme";
export const THEME_ATTRIBUTE = "data-theme";

export const FONT_STORAGE_KEY = "novellm-font";
export const FONT_ATTRIBUTE = "data-font";

/**
 * サイト全体の着せ替えプリセット。
 * - value は data-theme 属性値そのもの（globals.css の [data-theme="..."] と対応）
 * - background は初回描画前の背景色（FOUC 防止）に使う
 * - accent はピッカーのスウォッチ表示用（CSS 側の --color-emerald-600 と揃える）
 */
export const THEME_PRESETS = [
  { value: "paper", label: "紙色", scheme: "light", background: "#faf7f0", accent: "#047857" },
  { value: "bunko", label: "文庫", scheme: "light", background: "#f6f0dd", accent: "#a83a20" },
  { value: "sakura", label: "桜", scheme: "light", background: "#fdf3f5", accent: "#be123c" },
  { value: "mori", label: "森", scheme: "light", background: "#eef4ec", accent: "#166534" },
  { value: "yuki", label: "雪", scheme: "light", background: "#f4f8fc", accent: "#0369a1" },
  { value: "yozora", label: "夜空", scheme: "dark", background: "#0b1020", accent: "#38bdf8" },
  { value: "neko", label: "猫", scheme: "light", background: "#fff6ea", accent: "#8a4b2a" },
  { value: "umi", label: "海", scheme: "light", background: "#eaf6f5", accent: "#036d7a" },
  // 装丁（書物の装丁のような細部の作り込み。淡い灰＋墨＋朱＋真鍮の補助罫）
  { value: "soutei", label: "装丁", scheme: "light", background: "#f2f2ef", accent: "#b33a2b" },
  // ベータテスター限定（深い藍＋金）。対象判定はサーバー側（src/lib/beta.ts）
  { value: "beta", label: "ベータ", scheme: "dark", background: "#12102b", accent: "#d4a017" },
] as const;

/** ベータテスター限定テーマの値。対象外にはピッカーで鍵付き表示し、適用もしない */
export const BETA_THEME_VALUE = "beta";

export const THEME_VALUES = THEME_PRESETS.map((preset) => preset.value);
export type ThemeValue = (typeof THEME_PRESETS)[number]["value"];

/** 未選択時の既定テーマ（紙色） */
export const DEFAULT_THEME: ThemeValue = "paper";

/**
 * サイト既定テーマ(管理画面のサイト設定で選ぶ値)。
 * プリセット名に加えて、旧値 "light"/"dark" と "system" も受理する
 * （保存済み設定や旧クライアントからの入力で壊れないため）。
 * zod をクライアントバンドルへ引き込まないよう、ここでは site-settings に依存させない。
 */
export type ThemeDefault = ThemeValue | "light" | "dark" | "system";

/**
 * 保存値・設定値をプリセットへ読み替える。
 * 旧テーマの "light" は紙色、"dark" は夜空に対応させ、見た目が勝手に変わらないようにする。
 */
export function parseThemeValue(value: string | null | undefined): ThemeValue | null {
  if (value === "light") return "paper";
  if (value === "dark") return "yozora";
  return THEME_PRESETS.some((preset) => preset.value === value)
    ? (value as ThemeValue)
    : null;
}

/**
 * フォント着せ替えの選択肢。
 * - group "device": 端末のシステムフォント（外部読み込みなし・軽い）
 * - group "web": Google Fonts の Web フォント（SIL OFL 1.1）。
 *   選んだフォントだけを遅延読み込みする（cssUrl は unicode-range で
 *   サブセット分割された CSS で、display=swap により文字が消える時間はない）
 */
export const FONT_OPTIONS = [
  { value: "gothic", label: "ゴシック", group: "device", cssUrl: null },
  { value: "mincho", label: "明朝", group: "device", cssUrl: null },
  { value: "maru", label: "丸ゴシック", group: "device", cssUrl: null },
  {
    value: "zen-kaku",
    label: "Zen角ゴシック",
    group: "web",
    cssUrl:
      "https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap",
  },
  {
    value: "hina-mincho",
    label: "ひな明朝",
    group: "web",
    cssUrl: "https://fonts.googleapis.com/css2?family=Hina+Mincho&display=swap",
  },
  {
    value: "zen-maru",
    label: "Zen丸ゴシック",
    group: "web",
    cssUrl:
      "https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@400;500;700&display=swap",
  },
  {
    value: "kiwi-maru",
    label: "キウイ丸",
    group: "web",
    cssUrl:
      "https://fonts.googleapis.com/css2?family=Kiwi+Maru:wght@400;500&display=swap",
  },
] as const;

export const FONT_VALUES = FONT_OPTIONS.map((option) => option.value);
export type FontValue = (typeof FONT_OPTIONS)[number]["value"];

/** 未選択時の既定フォント（ゴシック。エディタ本文は従来どおり明朝のまま） */
export const DEFAULT_FONT: FontValue = "gothic";

export function parseFontValue(value: string | null | undefined): FontValue | null {
  return FONT_OPTIONS.some((option) => option.value === value)
    ? (value as FontValue)
    : null;
}

/** Web フォントの CSS URL（端末フォントは null）。選んだ分だけ読み込むために使う */
export function webFontCssUrl(value: FontValue): string | null {
  return FONT_OPTIONS.find((option) => option.value === value)?.cssUrl ?? null;
}

/**
 * 初回描画前にテーマとフォントを確定させるためのインラインスクリプト。
 *
 * 優先順位: ユーザーが選んだテーマ(localStorage) > サイト既定テーマ > CSS の既定（紙色）。
 * 旧保存値 "light"/"dark" は紙色/夜空へ読み替える。
 * フォントは保存値があるときだけ属性を付ける（未選択時は従来の見た目を保つため）。
 *
 * ベータテスター限定テーマは、サーバー側で判定済みのとき（betaTester=true）だけ
 * 許可リストへ入れる。対象外の端末では localStorage に手で値を入れても適用されず、
 * サイト既定テーマへフォールバックする。判定結果は data-beta-tester 属性でも渡し、
 * 着せ替えピッカーの鍵付き表示に使う。
 */
export function getThemeBootstrapScript(
  defaultTheme: ThemeDefault = "system",
  options: { betaTester?: boolean } = {},
): string {
  const betaTester = options.betaTester === true;
  const parsedFallback = parseThemeValue(defaultTheme);
  const fallback =
    parsedFallback === BETA_THEME_VALUE && !betaTester ? DEFAULT_THEME : parsedFallback;
  const allowedPresets = THEME_PRESETS.filter(
    (preset) => betaTester || preset.value !== BETA_THEME_VALUE,
  );
  const backgrounds = Object.fromEntries(
    allowedPresets.map((preset) => [preset.value, preset.background]),
  );
  const schemes = Object.fromEntries(
    allowedPresets.map((preset) => [preset.value, preset.scheme]),
  );
  const paint = (themeExpr: string) =>
    `document.documentElement.style.backgroundColor=${JSON.stringify(backgrounds)}[${themeExpr}];document.documentElement.style.colorScheme=${JSON.stringify(schemes)}[${themeExpr}];`;
  const fallbackScript = fallback
    ? `else{document.documentElement.setAttribute("${THEME_ATTRIBUTE}","${fallback}");${paint(`"${fallback}"`)}}`
    : "";
  const themeList = THEME_VALUES.filter(
    (value) => betaTester || value !== BETA_THEME_VALUE,
  )
    .map((value) => `"${value}"`)
    .join(",");
  const fontList = FONT_VALUES.map((value) => `"${value}"`).join(",");
  // Web フォントを選んでいる端末では、初回描画前にそのフォントの CSS だけを差し込む。
  // display=swap なので、読み込み中も代替フォントで文字は表示される。
  const webFontUrls = Object.fromEntries(
    FONT_OPTIONS.filter((option) => option.cssUrl).map((option) => [
      option.value,
      option.cssUrl,
    ]),
  );
  return (
    `(function(){try{` +
    `document.documentElement.setAttribute("data-beta-tester","${betaTester ? "1" : "0"}");` +
    `var t=localStorage.getItem("${THEME_STORAGE_KEY}");` +
    `if(t==="light")t="paper";else if(t==="dark")t="yozora";` +
    `if([${themeList}].indexOf(t)>=0){document.documentElement.setAttribute("${THEME_ATTRIBUTE}",t);${paint("t")}}` +
    `${fallbackScript}` +
    `var f=localStorage.getItem("${FONT_STORAGE_KEY}");` +
    `if([${fontList}].indexOf(f)>=0){document.documentElement.setAttribute("${FONT_ATTRIBUTE}",f);` +
    `var u=${JSON.stringify(webFontUrls)}[f];` +
    `if(u){var p=document.createElement("link");p.rel="preconnect";p.href="https://fonts.gstatic.com";p.crossOrigin="anonymous";document.head.appendChild(p);` +
    `var l=document.createElement("link");l.rel="stylesheet";l.href=u;l.setAttribute("data-novellm-webfont",f);document.head.appendChild(l)}}` +
    `}catch(e){}})();`
  );
}
