/**
 * レイアウトを画面へ適用するための CSS 生成ヘルパー。
 * - buildLayoutStyleSheet: `.novel-editor-container` 向けの CSS 変数宣言
 * - layoutDataAttributes: globals.css が参照する状態属性
 */

import { layoutToCssVars, normalizeLayout, type WorkLayout } from "./types";

/** 適用先セレクタ。エディタ本体の外枠(EditorContent)に付いている */
export const LAYOUT_CONTAINER_SELECTOR = ".novel-editor-container";

/** 注入する <style> 要素の id。重複挿入の検出に使える */
export const LAYOUT_STYLE_ELEMENT_ID = "novel-layout-style";

/** レイアウト適用中を示す属性。globals.css 側の組版ルールはこの属性配下でだけ有効になる */
export const LAYOUT_ACTIVE_ATTRIBUTE = "data-layout";

/**
 * `.novel-editor-container` に CSS カスタムプロパティを流し込む CSS を作る。
 * パネルはこの文字列を <style> として描画する。
 */
export function buildLayoutStyleSheet(
  layout: WorkLayout,
  selector: string = LAYOUT_CONTAINER_SELECTOR,
): string {
  const vars = layoutToCssVars(layout);
  const declarations = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n");
  return `${selector} {\n${declarations}\n}\n`;
}

/**
 * globals.css が参照する状態属性。
 * `.novel-editor-container` 要素へ setAttribute する。
 */
export function layoutDataAttributes(layout: WorkLayout): Record<string, string> {
  const normalized = normalizeLayout(layout);
  return {
    [LAYOUT_ACTIVE_ATTRIBUTE]: "custom",
    "data-direction": normalized.direction,
    "data-font": normalized.fontFamily,
    "data-columns": String(normalized.columns),
    "data-layout-theme": normalized.theme,
    "data-page-view": normalized.pageView ? "true" : "false",
  };
}

/**
 * エディタ外枠へレイアウトを適用する。
 * 要素が見つからない(まだ描画されていない)場合は false を返す。
 */
export function applyLayoutToDom(
  layout: WorkLayout,
  root: ParentNode | null = typeof document === "undefined" ? null : document,
): boolean {
  if (!root) return false;
  const elements = root.querySelectorAll<HTMLElement>(LAYOUT_CONTAINER_SELECTOR);
  if (elements.length === 0) return false;
  const attributes = layoutDataAttributes(layout);
  const vars = layoutToCssVars(layout);
  elements.forEach((element) => {
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    for (const [name, value] of Object.entries(vars)) {
      element.style.setProperty(name, value);
    }
  });
  return true;
}
