import type { ReactNode } from "react";

/**
 * 公開読書ページ用に ProseMirror JSON を表示する軽量レンダラ。
 * ルビ・圏点の mark に対応する（編集はしないので表示専用）。
 */
interface PMMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface PMNode {
  type: string;
  text?: string;
  marks?: PMMark[];
  content?: PMNode[];
}

function renderInline(node: PMNode, key: number): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  if (node.type !== "text" || typeof node.text !== "string") return null;
  let content: ReactNode = node.text;
  for (const mark of node.marks ?? []) {
    if (mark.type === "ruby" && typeof mark.attrs?.text === "string" && mark.attrs.text !== "") {
      content = (
        <ruby>
          {content}
          <rt>{mark.attrs.text}</rt>
        </ruby>
      );
    } else if (mark.type === "emph") {
      // data-emph を付け、globals.css の圏点位置（縦書きでは右側）の指定を効かせる
      content = <span data-emph="dot">{content}</span>;
    }
  }
  return <span key={key}>{content}</span>;
}

export function DocRenderer({ docJson }: { docJson: string }) {
  let doc: PMNode | null = null;
  try {
    doc = JSON.parse(docJson) as PMNode;
  } catch {
    doc = null;
  }
  if (!doc || !Array.isArray(doc.content)) {
    return <p className="text-neutral-500">本文を表示できませんでした</p>;
  }
  return (
    <>
      {doc.content.map((block, i) => {
        if (block.type !== "paragraph") return null;
        const inlines = (block.content ?? []).map((node, j) => renderInline(node, j));
        const isEmpty = (block.content ?? []).length === 0;
        return (
          <p key={i} className="novel-paragraph">
            {isEmpty ? "　" : inlines}
          </p>
        );
      })}
    </>
  );
}
