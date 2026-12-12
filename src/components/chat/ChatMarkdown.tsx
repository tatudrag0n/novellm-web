import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type MarkdownInline } from "@/lib/chat/markdown";

/** AIチャットの返答をMarkdownとして描画する（生HTMLは解釈しない） */

function renderInline(nodes: MarkdownInline[], keyPrefix: string): ReactNode {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (node.type) {
      case "bold":
        return (
          <strong key={key} className="font-semibold text-neutral-50">
            {renderInline(node.children, key)}
          </strong>
        );
      case "italic":
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case "code":
        return (
          <code
            key={key}
            className="bg-neutral-800 px-1 py-0.5 font-mono text-[0.88em] text-emerald-300"
          >
            {node.text}
          </code>
        );
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noreferrer noopener"
            className="text-emerald-300 underline decoration-dotted underline-offset-2 hover:text-emerald-200"
          >
            {renderInline(node.children, key)}
          </a>
        );
      default:
        return <Fragment key={key}>{node.text}</Fragment>;
    }
  });
}

function renderLines(lines: MarkdownInline[][], keyPrefix: string): ReactNode {
  return lines.map((line, i) => (
    <Fragment key={`${keyPrefix}-${i}`}>
      {i > 0 && <br />}
      {renderInline(line, `${keyPrefix}-${i}`)}
    </Fragment>
  ));
}

export function ChatMarkdown({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      {blocks.map((block, i) => {
        const key = `block-${i}`;
        switch (block.type) {
          case "heading": {
            const className =
              block.level === 1
                ? "text-base font-bold text-neutral-50"
                : block.level === 2
                  ? "text-[15px] font-bold text-neutral-50"
                  : "text-sm font-semibold text-neutral-100";
            return (
              <p key={key} className={className}>
                {renderInline(block.children, key)}
              </p>
            );
          }
          case "list": {
            const ListTag = block.ordered ? "ol" : "ul";
            return (
              <ListTag
                key={key}
                className={`space-y-1.5 pl-5 ${block.ordered ? "list-decimal" : "list-disc"}`}
              >
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`} className="pl-0.5">
                    {renderInline(item, `${key}-${j}`)}
                  </li>
                ))}
              </ListTag>
            );
          }
          case "quote":
            return (
              <blockquote
                key={key}
                className="border-l-[3px] border-emerald-700 bg-neutral-950/60 px-3 py-2 text-neutral-300"
              >
                {renderLines(block.lines, key)}
              </blockquote>
            );
          case "code":
            return (
              <pre
                key={key}
                className="overflow-x-auto border border-neutral-800 bg-neutral-950 px-3 py-2.5 font-mono text-[13px] leading-relaxed text-neutral-200"
              >
                <code>{block.text}</code>
              </pre>
            );
          case "hr":
            return <hr key={key} className="border-neutral-800" />;
          default:
            return <p key={key}>{renderLines(block.lines, key)}</p>;
        }
      })}
    </div>
  );
}
