import type { PMNode } from "@/lib/docText";

export interface ExportSegment {
  text: string;
  ruby?: string;
  emph?: boolean;
}

export type ExportBlock = ExportSegment[];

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

/** 投稿サイト記法(なろう・カクヨム系): |基底《ルビ》 */
export function renderNarou(blocks: ExportBlock[]): string {
  return blocks
    .map((block) => block.map((seg) => (seg.ruby ? `|${seg.text}《${seg.ruby}》` : seg.text)).join(""))
    .join("\n");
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

export function docJsonToNarou(docJson: string): string {
  const blocks = docToBlocks(JSON.parse(docJson) as PMNode);
  return `${renderNarou(blocks)}\n`;
}
