export interface PMMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface PMNode {
  type: string;
  text?: string;
  content?: PMNode[];
  marks?: PMMark[];
  attrs?: Record<string, unknown>;
}

/** ProseMirror JSON(doc)から装飾を除いた平文を抽出する */
export function docToPlainText(doc: PMNode): string {
  if (doc.type !== "doc") throw new Error("expected a doc node");
  const lines = (doc.content ?? []).map((block) => blockContentToText(block));
  return lines.join("\n");
}

function blockContentToText(node: PMNode): string {
  if (node.type === "hardBreak") return "\n";
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(blockContentToText).join("");
}

/** 文字数(コードポイント数・絵文字を1文字として数える) */
export function countChars(text: string): number {
  return Array.from(text).length;
}
