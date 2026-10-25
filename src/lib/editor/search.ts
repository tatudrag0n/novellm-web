import type { Editor } from "@tiptap/react";

interface OffsetEntry {
  plainOffset: number;
  pos: number;
}

export interface SearchHit {
  from: number;
  to: number;
  plainOffset: number;
}

/** エディタ本文を平文化し、各文字の ProseMirror 位置マップを作る */
export function buildPlainMap(editor: Editor): { plain: string; map: OffsetEntry[] } {
  let plain = "";
  const map: OffsetEntry[] = [];
  editor.state.doc.descendants((node, offsetPos) => {
    if (node.isText) {
      const t = node.text ?? "";
      for (let i = 0; i < t.length; i++) {
        map.push({ plainOffset: plain.length + i, pos: offsetPos + i });
      }
      plain += t;
    } else if (node.type.name === "hardBreak") {
      map.push({ plainOffset: plain.length, pos: offsetPos });
      plain += "\n";
    }
  });
  return { plain, map };
}

/** query 内の改行は無視(段落跨ぎ検索は簡易実装) */
export function findInDoc(
  editor: Editor,
  query: string,
  fromOffset = 0,
  backward = false,
): SearchHit | null {
  const norm = query.replaceAll("\n", "");
  if (norm.length === 0) return null;
  const { plain, map } = buildPlainMap(editor);
  let idx: number;
  if (backward) {
    const upto = Math.min(fromOffset, plain.length);
    idx = plain.slice(0, upto).lastIndexOf(norm);
  } else {
    idx = plain.indexOf(norm, fromOffset);
  }
  while (idx >= 0) {
    const start = map.find((e) => e.plainOffset === idx);
    const end = [...map].reverse().find((e) => e.plainOffset <= idx + norm.length - 1);
    if (start && end && end.pos >= start.pos) {
      return { from: start.pos, to: end.pos + 1, plainOffset: idx };
    }
    idx = plain.indexOf(norm, idx + 1);
  }
  return null;
}

export function replaceInDoc(editor: Editor, hit: SearchHit, replacement: string): void {
  editor.chain().focus().insertContentAt({ from: hit.from, to: hit.to }, replacement).run();
}
