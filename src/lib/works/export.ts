import type { PMNode } from "@/lib/docText";
import type { NotationBlock, NotationSegment } from "@/lib/notation/types";

/** 書き出し用の断片。カクヨム/なろう記法と共通の型。 */
export type ExportSegment = NotationSegment;

/** 書き出し用の段落。 */
export type ExportBlock = NotationBlock;

function inlineSegments(node: PMNode): ExportSegment[] {
  const segments: ExportSegment[] = [];
  const walk = (n: PMNode): void => {
    if (n.type === "hardBreak") {
      segments.push({ text: "\n" });
      return;
    }
    if (n.type === "text") {
      const ruby = n.marks?.find((m) => m.type === "ruby");
      const emph = n.marks?.some((m) => m.type === "emph");
      segments.push({
        text: n.text ?? "",
        ruby: typeof ruby?.attrs?.text === "string" ? ruby.attrs.text : undefined,
        emph: emph || undefined,
      });
      return;
    }
    for (const child of n.content ?? []) walk(child);
  };
  walk(node);
  return segments;
}

/** ProseMirror doc を段落ごとのセグメントに変換する */
export function docToBlocks(doc: PMNode): ExportBlock[] {
  if (doc.type !== "doc") throw new Error("expected a doc node");
  return (doc.content ?? []).map((block) => inlineSegments(block));
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function segmentToMarkdown(seg: ExportSegment): string {
  let text = escapeHtml(seg.text);
  if (seg.ruby) text = `<ruby>${text}<rt>${escapeHtml(seg.ruby)}</rt></ruby>`;
  if (seg.emph) text = `<span class="emph">${text}</span>`;
  return text;
}

/** Markdown 本文(段落は空行区切り)。ルビ・圏点はインライン HTML で保持する */
export function renderMarkdown(blocks: ExportBlock[]): string {
  return blocks
    .map((block) => block.map(segmentToMarkdown).join("").trimEnd())
    .join("\n\n");
}

/** 平文(ルビは「基底(ルビ)」) */
export function renderPlain(blocks: ExportBlock[]): string {
  return blocks
    .map((block) =>
      block.map((seg) => (seg.ruby ? `${seg.text}(${seg.ruby})` : seg.text)).join(""),
    )
    .join("\n");
}

export interface NarouRenderOptions {
  /**
   * true なら圏点を 《《…》》 で出力する。
   * 既定は false(従来の docJsonToNarou の出力を変えないため圏点を落とす)。
   */
  emph?: boolean;
}

function segmentToNarou(seg: ExportSegment, withEmph: boolean): string {
  let text = seg.ruby ? `|${seg.text}《${seg.ruby}》` : seg.text;
  if (withEmph && seg.emph) text = `《《${text}》》`;
  return text;
}

/** 投稿サイト記法(なろう・カクヨム系): |基底《ルビ》 */
export function renderNarou(blocks: ExportBlock[], options: NarouRenderOptions = {}): string {
  const withEmph = options.emph ?? false;
  return blocks
    .map((block) => block.map((seg) => segmentToNarou(seg, withEmph)).join(""))
    .join("\n");
}

/**
 * 投稿サイト記法(圏点つき)。
 * ルビは |基底《ルビ》、圏点は 《《…》》。
 * ルビの基底に圏点も付く場合は 《《|基底《ルビ》》》 になる(parseNotation で往復可能)。
 */
export function renderKakuyomu(blocks: ExportBlock[]): string {
  return renderNarou(blocks, { emph: true });
}

export function docJsonToMarkdown(docJson: string, title?: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  const body = renderMarkdown(blocks);
  return title ? `# ${title}\n\n${body}\n` : `${body}\n`;
}

export function docJsonToPlain(docJson: string, title?: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  const body = renderPlain(blocks);
  return title ? `${title}\n\n${body}\n` : `${body}\n`;
}

/** なろう記法(従来どおり圏点は出力しない)。 */
export function docJsonToNarou(docJson: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  return `${renderNarou(blocks)}\n`;
}

/** なろう記法(圏点を 《《…》》 で残す)。 */
export function docJsonToNarouWithEmph(docJson: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  return `${renderNarou(blocks, { emph: true })}\n`;
}

/**
 * カクヨム記法。なろうと同じ記法を共有するため出力は docJsonToNarouWithEmph と一致するが、
 * 呼び出し側の意図(投稿先)を明示するために別名で提供する。
 */
export function docJsonToKakuyomu(docJson: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  return `${renderKakuyomu(blocks)}\n`;
}
