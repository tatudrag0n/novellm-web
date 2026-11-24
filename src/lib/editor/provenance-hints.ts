import { paragraphHash, splitParagraphs } from "@/lib/works/provenance-core";

/**
 * 来歴（AI 生成度）判定のためのクライアント側ヒント収集。
 * AI パネルの挿入と貼り付けはクライアントで起きるため、段落ハッシュを
 * 集めて保存リクエストに添付する（判定そのものはサーバー側で行う）。
 */
export interface ProvenanceHintBag {
  ai: Set<string>;
  paste: Set<string>;
}

export function createHintBag(): ProvenanceHintBag {
  return { ai: new Set<string>(), paste: new Set<string>() };
}

export function registerHintText(bag: ProvenanceHintBag, kind: "ai" | "paste", text: string): void {
  for (const paragraph of splitParagraphs(text)) {
    bag[kind].add(paragraphHash(paragraph));
  }
}

export function snapshotHints(bag: ProvenanceHintBag): { ai: string[]; paste: string[] } {
  return { ai: [...bag.ai], paste: [...bag.paste] };
}

export function clearHints(bag: ProvenanceHintBag, sent: { ai: string[]; paste: string[] }): void {
  for (const h of sent.ai) bag.ai.delete(h);
  for (const h of sent.paste) bag.paste.delete(h);
}

// 貼り付けの記録は TipTap 拡張（NovelEditor）から届くため、
// エディタページ単位のレコーダをモジュール経由で受け渡す。
let pasteRecorder: ((text: string) => void) | null = null;

export function setPasteRecorder(fn: ((text: string) => void) | null): void {
  pasteRecorder = fn;
}

export function recordPasteText(text: string): void {
  if (text.trim() !== "") pasteRecorder?.(text);
}
