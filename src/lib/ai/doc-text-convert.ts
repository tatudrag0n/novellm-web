/**
 * 平文テキストと ProseMirror doc JSON の相互変換(AI チャットの本文操作用)。
 *
 * - 1 行 = 1 段落として扱う。空行も空段落として保持する。
 * - ルビ・圏点などの装飾は平文では表せないため、置き換え保存では失われる。
 *   そのため本文の置き換えは破壊的操作として扱い、呼び出し側で
 *   バックアップ + リビジョン保存 (reason: "ai_adopt") を必ず行う。
 */
import type { PMNode } from "@/lib/docText";

/** 平文を ProseMirror doc JSON 文字列へ変換する */
export function plainTextToDocJson(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized === "" ? [""] : normalized.split("\n");
  const doc: PMNode = {
    type: "doc",
    content: lines.map((line) =>
      line === ""
        ? { type: "paragraph" }
        : { type: "paragraph", content: [{ type: "text", text: line }] },
    ),
  };
  return JSON.stringify(doc);
}

/** 既存 doc JSON の末尾へ平文を追加した doc JSON を返す */
export function appendTextToDocJson(docJson: string, text: string): string {
  let doc: PMNode;
  try {
    doc = JSON.parse(docJson) as PMNode;
  } catch {
    throw new Error("既存の本文データが不正です");
  }
  if (doc.type !== "doc") throw new Error("既存の本文データが不正です");
  const addition = JSON.parse(plainTextToDocJson(text)) as PMNode;
  const content = [...(doc.content ?? []), ...(addition.content ?? [])];
  return JSON.stringify({ type: "doc", content });
}
