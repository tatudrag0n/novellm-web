"use client";

import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { useCallback, useEffect, useState } from "react";
import { RubyMark } from "./extensions/ruby";
import { EmphMark } from "./extensions/emph";
import { convertRubyTags } from "./convertRuby";
import { VoiceInput } from "./VoiceInput";

function buildStarterKit() {
  return StarterKit.configure({
    blockquote: false,
    bold: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    italic: false,
    link: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    strike: false,
    underline: false,
    dropcursor: false,
    gapcursor: false,
    trailingNode: false,
  });
}

export function useNovelEditor(
  docJson: string | null,
  onUpdate: (editor: Editor) => void,
): Editor | null {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      buildStarterKit(),
      Placeholder.configure({ placeholder: "本文をここに入力してください…" }),
      RubyMark,
      EmphMark,
    ],
    content: docJson ? (JSON.parse(docJson) as JSONContent) : "",
    editorProps: {
      attributes: { class: "novel-editor" },
      transformPastedHTML: (html: string) => convertRubyTags(html),
    },
    // 1 文字ごとに本文全体を JSON 化すると長編で重くなるため、
    // シリアライズは保存時に行い、ここでは変更の通知だけする。
    onUpdate: ({ editor: ed }) => {
      onUpdate(ed);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (!docJson) {
      editor.commands.setContent("");
      return;
    }
    editor.commands.setContent(JSON.parse(docJson) as JSONContent, { emitUpdate: false });
  }, [editor, docJson]);

  return editor;
}

export function NovelEditor({ editor }: { editor: Editor | null }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <EditorContent editor={editor} className="novel-editor-container" />
    </div>
  );
}

export function FormatToolbar({
  editor,
  voiceEnabled,
}: {
  editor: Editor | null;
  voiceEnabled: boolean;
}) {
  const [rubyInput, setRubyInput] = useState(false);
  const [rubyText, setRubyText] = useState("");

  const applyRuby = useCallback(
    (text: string) => {
      if (!editor) return;
      editor.chain().focus().setMark("ruby", { text }).run();
    },
    [editor],
  );

  const openRubyInput = useCallback((): void => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    if (from === to) return;
    const existing = editor.getAttributes("ruby");
    setRubyText(existing && typeof existing.text === "string" ? existing.text : "");
    setRubyInput(true);
  }, [editor]);

  if (!editor) return null;

  return (
    <div className="relative flex items-center gap-1 border-b border-neutral-800 px-4 py-1.5">
      <VoiceInput editor={editor} enabled={voiceEnabled} />
      <span className="mx-1 h-4 w-px bg-neutral-800" />
      <button
        type="button"
        onClick={openRubyInput}
        className="rounded px-2 py-1 text-xs transition-colors hover:bg-neutral-800"
        title="ルビを設定(対象を選択して押す)"
      >
        ルビ
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().toggleEmph().run()}
        className="rounded px-2 py-1 text-xs transition-colors hover:bg-neutral-800"
        title="圏点(ゴマ点)"
      >
        圏点
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().unsetMark("ruby").unsetMark("emph").run()}
        className="rounded px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-neutral-800"
        title="装飾を解除"
      >
        解除
      </button>

      {rubyInput && (
        <div className="absolute left-16 top-full z-10 mt-1 flex gap-1 rounded border border-neutral-700 bg-neutral-900 p-2 shadow-lg">
          <input
            value={rubyText}
            onChange={(e) => setRubyText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                applyRuby(rubyText);
                setRubyInput(false);
              } else if (e.key === "Escape") {
                setRubyInput(false);
              }
            }}
            placeholder="ルビ文字(例: かんじ)"
            className="w-40 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
            autoFocus
          />
          <button
            type="button"
            onClick={() => {
              applyRuby(rubyText);
              setRubyInput(false);
            }}
            className="rounded bg-emerald-600 px-2 py-1 text-xs text-white transition-colors hover:bg-emerald-500"
          >
            適用
          </button>
        </div>
      )}
    </div>
  );
}
