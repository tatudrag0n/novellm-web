"use client";

import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RubyMark } from "./extensions/ruby";
import { EmphMark } from "./extensions/emph";
import { convertRubyTags } from "./convertRuby";
import { VoiceInput } from "./VoiceInput";
import { LayoutPanel } from "./LayoutPanel";
import { parseNotation } from "@/lib/notation/parse";
import { looksLikeNotation } from "@/lib/notation/detect";
import { segmentsToPmJson } from "@/lib/notation/serialize";
import type { NotationSegment, NotationStyle } from "@/lib/notation/types";
import { mapAnnotatedRanges, type SelectionTextNode } from "@/lib/editor/annotation";
import { recordPasteText } from "@/lib/editor/provenance-hints";
import { containsLatin, englishToKatakana } from "@/lib/text/katakana";
import { requestEnglishTranslation } from "@/lib/ai/translate-client";
import { readStoredProviderId } from "@/lib/ai/provider-preference";
import type { RubyPreset } from "@/lib/ruby/types";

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

/**
 * なろう/カクヨム記法のテキストを貼り付けたとき、ルビ・圏点 mark 付きの
 * 本文へ変換して取り込む(HTML 貼付は convertRubyTags に任せる)。
 */
const NotationPaste = Extension.create({
  name: "notationPaste",

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) => {
            const clipboard = (event as ClipboardEvent).clipboardData;
            if (!clipboard) return false;
            const text = clipboard.getData("text/plain");
            const html = clipboard.getData("text/html");
            // 来歴（AI 生成度）の判定用に、貼り付けたテキストを記録する
            if (text) recordPasteText(text);
            // HTML 付きの貼付は既存の transformPastedHTML に任せる
            if (!text || html) return false;
            if (!looksLikeNotation(text)) return false;
            const doc = segmentsToPmJson(parseNotation(text, "narou"));
            editor
              .chain()
              .focus()
              .insertContent(doc.content as unknown as JSONContent[])
              .run();
            return true;
          },
        },
      }),
    ];
  },
});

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
      NotationPaste,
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

/**
 * エディタ本体。親(WorkEditor)は文字数・保存状態の更新で定期的に再レンダリング
 * されるため、props が同じなら再描画をスキップするよう memo 化する。
 * editor インスタンスは useEditor が同一参照を返すので memo が効く。
 */
export const NovelEditor = memo(function NovelEditor({ editor }: { editor: Editor | null }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <EditorContent editor={editor} className="novel-editor-container" />
    </div>
  );
});

/**
 * 選択範囲のテキストノードを、既存のルビ・圏点 mark 付きセグメントとして取り出す。
 * 自動ルビ/圏点の入力に使う(既存のルビを尊重するため)。
 */
function collectSelection(editor: Editor): {
  segments: NotationSegment[];
  nodes: SelectionTextNode[];
  plain: string;
} {
  const { from, to } = editor.state.selection;
  const segments: NotationSegment[] = [];
  const nodes: SelectionTextNode[] = [];
  let charOffset = 0;

  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || typeof node.text !== "string" || node.text === "") return;
    const start = Math.max(pos, from);
    const end = Math.min(pos + node.text.length, to);
    if (end <= start) return;
    const text = node.text.slice(start - pos, end - pos);
    const rubyMark = node.marks.find((mark) => mark.type.name === "ruby");
    const rubyText =
      typeof rubyMark?.attrs.text === "string" ? rubyMark.attrs.text.trim() : "";
    const emph = node.marks.some((mark) => mark.type.name === "emph");
    nodes.push({
      charStart: charOffset,
      charEnd: charOffset + text.length,
      absFrom: start,
      absTo: end,
    });
    segments.push({ text, ruby: rubyText || undefined, emph: emph || undefined });
    charOffset += text.length;
  });

  return { segments, nodes, plain: segments.map((segment) => segment.text).join("") };
}

/**
 * 自動付与の結果を選択範囲へ mark として反映する。
 * 1 トランザクションで行うので Undo は 1 回で戻る。
 */
function applySegments(
  editor: Editor,
  annotated: NotationSegment[],
  emphStyle: string,
): boolean {
  const { nodes, plain } = collectSelection(editor);
  if (nodes.length === 0) return false;
  const annotatedLength = annotated.reduce((total, segment) => total + segment.text.length, 0);
  // 処理中に選択範囲が変わっていたら何もしない(誤った位置への付与を避ける)
  if (annotatedLength !== plain.length) return false;
  const ranges = mapAnnotatedRanges(annotated, nodes);

  const { from, to } = editor.state.selection;
  const { state, view } = editor;
  const tr = state.tr;
  const rubyType = state.schema.marks.ruby;
  const emphType = state.schema.marks.emph;
  if (rubyType) tr.removeMark(from, to, rubyType);
  if (emphType) tr.removeMark(from, to, emphType);

  for (const range of ranges) {
    if (range.ruby && rubyType) {
      tr.addMark(range.absFrom, range.absTo, rubyType.create({ text: range.ruby }));
    }
    if (range.emph && emphType) {
      tr.addMark(range.absFrom, range.absTo, emphType.create({ style: emphStyle }));
    }
  }

  view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

const NOTATION_STYLE_LABEL: Record<NotationStyle, string> = {
  narou: "なろう",
  kakuyomu: "カクヨム",
};

export const FormatToolbar = memo(function FormatToolbar({
  editor,
  voiceEnabled,
  workId,
}: {
  editor: Editor | null;
  voiceEnabled: boolean;
  workId?: string;
}) {
  const [rubyInput, setRubyInput] = useState(false);
  const [rubyText, setRubyText] = useState("");
  const [busy, setBusy] = useState<null | "translate" | "auto">(null);
  const [message, setMessage] = useState<string | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [notationOpen, setNotationOpen] = useState(false);
  const [presets, setPresets] = useState<RubyPreset[] | null>(null);
  const [presetId, setPresetId] = useState("");
  const [notationText, setNotationText] = useState("");
  const [notationStyle, setNotationStyle] = useState<NotationStyle>("narou");
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string | null) => {
    setMessage(text);
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    if (text) {
      messageTimerRef.current = setTimeout(() => setMessage(null), 6000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    };
  }, []);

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

  /** 選択範囲を英語に翻訳して置き換える */
  const translateSelection = useCallback(async (): Promise<void> => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      notify("翻訳する本文を選択してください");
      return;
    }
    const source = editor.state.doc.textBetween(from, to, "\n", "\n").trim();
    if (source === "") {
      notify("翻訳する本文を選択してください");
      return;
    }
    setBusy("translate");
    notify("英訳しています…");
    try {
      // AI パネルで選択中のプロバイダーを使う(未選択なら既定プロバイダー)。
      const english = await requestEnglishTranslation(source, {
        providerId: readStoredProviderId(),
      });
      editor.chain().focus().insertContentAt({ from, to }, english).run();
      notify("選択範囲を英語に翻訳しました");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [editor, notify]);

  /** 選択範囲の英字をカタカナ読みに置き換える */
  const katakanaSelection = useCallback((): void => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      notify("範囲を選択してください");
      return;
    }
    const source = editor.state.doc.textBetween(from, to, "\n", "\n");
    if (!containsLatin(source)) {
      notify("選択範囲に英字が含まれていません");
      return;
    }
    const kana = englishToKatakana(source);
    if (kana.trim() === "") {
      notify("カタカナ読みを作れませんでした");
      return;
    }
    editor.chain().focus().insertContentAt({ from, to }, kana).run();
    notify("英字をカタカナ読みに置き換えました");
  }, [editor, notify]);

  /** 選択範囲の英字にカタカナ読みのルビを振る(本文は変えない) */
  const katakanaRuby = useCallback((): void => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      notify("範囲を選択してください");
      return;
    }
    const source = editor.state.doc.textBetween(from, to, "\n", "\n");
    if (!containsLatin(source)) {
      notify("選択範囲に英字が含まれていません");
      return;
    }
    const kana = englishToKatakana(source);
    if (kana.trim() === "") {
      notify("カタカナ読みを作れませんでした");
      return;
    }
    editor.chain().focus().setMark("ruby", { text: kana }).run();
    notify(`カタカナ読み「${kana}」をルビにしました`);
  }, [editor, notify]);

  const loadPresets = useCallback(async (): Promise<void> => {
    if (!workId) {
      notify("作品情報が取得できないため自動ルビを使えません");
      return;
    }
    if (presets) return;
    try {
      const res = await fetch(`/api/ruby-presets?workId=${encodeURIComponent(workId)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { presets?: RubyPreset[]; error?: string };
      if (!res.ok || !data.presets) throw new Error(data.error ?? "プリセットの取得に失敗しました");
      setPresets(data.presets);
      setPresetId((current) => (current !== "" ? current : (data.presets?.[0]?.id ?? "")));
    } catch (e) {
      notify((e as Error).message);
    }
  }, [notify, presets, workId]);

  const toggleAuto = useCallback((): void => {
    setNotationOpen(false);
    setAutoOpen((open) => {
      const next = !open;
      if (next) void loadPresets();
      return next;
    });
  }, [loadPresets]);

  /** プリセットを選択範囲へ自動適用する(既存ルビ・圏点は尊重) */
  const applyAutoAnnotation = useCallback(async (): Promise<void> => {
    if (!editor || !workId) return;
    const preset = presets?.find((item) => item.id === presetId);
    if (!preset) {
      notify("プリセットを選択してください");
      return;
    }
    const { segments, plain, nodes } = collectSelection(editor);
    if (nodes.length === 0) {
      notify("範囲を選択してください");
      return;
    }
    // 英字にはカタカナ読みを辞書として足す(英語カタカナルビ用)
    const latinWords = Array.from(new Set(plain.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [])).slice(0, 200);
    const extraTerms = latinWords
      .map((word) => ({ surface: word, ruby: englishToKatakana(word) }))
      .filter((term) => term.ruby !== "" && term.ruby !== term.surface);

    setBusy("auto");
    try {
      const res = await fetch("/api/ruby-presets/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, presetId: preset.id, segments, extraTerms }),
      });
      const data = (await res.json()) as {
        segments?: NotationSegment[];
        preset?: { id: string; name: string };
        error?: string;
      };
      if (!res.ok || !data.segments) throw new Error(data.error ?? "自動ルビに失敗しました");
      const applied = applySegments(editor, data.segments, preset.emphStyle);
      if (applied) {
        notify(`「${data.preset?.name ?? preset.name}」で自動ルビ・圏点を適用しました`);
        setAutoOpen(false);
      } else {
        notify("選択範囲が変わったため適用できませんでした。選び直してください");
      }
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [editor, notify, presetId, presets, workId]);

  const toggleNotation = useCallback((): void => {
    setAutoOpen(false);
    setNotationOpen((open) => {
      if (!open && editor) {
        const { from, to } = editor.state.selection;
        if (from !== to) {
          setNotationText(editor.state.doc.textBetween(from, to, "\n", "\n"));
        }
      }
      return !open;
    });
  }, [editor]);

  /** 記法テキストを取り込んでルビ・圏点 mark にする */
  const importNotation = useCallback((): void => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const hasSelection = from !== to;
    const source = hasSelection ? editor.state.doc.textBetween(from, to, "\n", "\n") : notationText;
    if (source.trim() === "") {
      notify("記法のテキストを貼り付けるか、本文を選択してください");
      return;
    }
    // 選択範囲の変換は既存本文の組み替えなので記録しない。外部テキストの取り込みは貼り付け扱い
    if (!hasSelection) recordPasteText(source);
    const content = segmentsToPmJson(parseNotation(source, notationStyle))
      .content as unknown as JSONContent[];
    if (hasSelection) {
      editor.chain().focus().deleteRange({ from, to }).insertContent(content).run();
    } else {
      editor.chain().focus().insertContent(content).run();
    }
    notify(`${NOTATION_STYLE_LABEL[notationStyle]}記法をルビ・圏点として取り込みました`);
    setNotationOpen(false);
    setNotationText("");
  }, [editor, notationStyle, notationText, notify]);

  const readClipboardNotation = useCallback(async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim() === "") {
        notify("クリップボードが空です");
        return;
      }
      setNotationText(text);
      notify("クリップボードから読み取りました。取り込むを押してください");
    } catch {
      notify("クリップボードを読めませんでした。貼り付けてください");
    }
  }, [notify]);

  const presetHint = useMemo(() => {
    const preset = presets?.find((item) => item.id === presetId);
    if (!preset) return "自動ルビ・圏点の付け方は /works/{id}/ruby で登録できます";
    return `辞書 ${preset.rules.dictionary.length} 語 / 自動圏点 ${preset.rules.emphWords.length} 語`;
  }, [presetId, presets]);

  if (!editor) return null;

  return (
    <div className="relative flex flex-wrap items-center gap-1 border-b border-neutral-800 px-4 py-1.5 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:[&_a]:inline-flex max-lg:[&_a]:min-h-9 max-lg:[&_a]:shrink-0 max-lg:[&_a]:items-center max-lg:[&_a]:whitespace-nowrap max-lg:[&_button]:min-h-9 max-lg:[&_button]:shrink-0 max-lg:[&_button]:whitespace-nowrap">
      <VoiceInput editor={editor} enabled={voiceEnabled} />
      <span className="mx-1 h-4 w-px bg-neutral-800" />
      <button
        type="button"
        onClick={openRubyInput}
        className="px-2 py-1 text-xs transition-colors hover:bg-neutral-800"
        title="ルビを設定(対象を選択して押す)"
      >
        ルビ
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().toggleEmph().run()}
        className="px-2 py-1 text-xs transition-colors hover:bg-neutral-800"
        title="圏点(ゴマ点)"
      >
        圏点
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().unsetMark("ruby").unsetMark("emph").run()}
        className="px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-neutral-800"
        title="装飾を解除"
      >
        解除
      </button>

      <span className="mx-1 h-4 w-px bg-neutral-800" />
      <button
        type="button"
        onClick={() => void translateSelection()}
        disabled={busy !== null}
        className="px-2 py-1 text-xs text-sky-300 transition-colors hover:bg-sky-950 disabled:text-neutral-500"
        title="選択範囲を英語に翻訳して置き換える"
      >
        {busy === "translate" ? "英訳中…" : "英訳"}
      </button>
      <button
        type="button"
        onClick={katakanaSelection}
        disabled={busy !== null}
        className="px-2 py-1 text-xs text-neutral-200 transition-colors hover:bg-neutral-800 disabled:text-neutral-500"
        title="選択範囲の英字をカタカナ読みに置き換える"
      >
        カナ
      </button>
      <button
        type="button"
        onClick={katakanaRuby}
        disabled={busy !== null}
        className="px-2 py-1 text-xs text-neutral-200 transition-colors hover:bg-neutral-800 disabled:text-neutral-500"
        title="選択範囲の英字にカタカナ読みのルビを振る"
      >
        カナルビ
      </button>

      <span className="mx-1 h-4 w-px bg-neutral-800" />
      <button
        type="button"
        onClick={toggleAuto}
        disabled={busy !== null}
        className={`px-2 py-1 text-xs transition-colors disabled:text-neutral-500 ${
          autoOpen ? "bg-emerald-700 text-white hover:bg-emerald-600" : "hover:bg-neutral-800"
        }`}
        title="登録した付け方で選択範囲に自動ルビ・圏点を振る"
      >
        {busy === "auto" ? "適用中…" : "自動ルビ"}
      </button>
      <button
        type="button"
        onClick={toggleNotation}
        className={`px-2 py-1 text-xs transition-colors ${
          notationOpen ? "bg-emerald-700 text-white hover:bg-emerald-600" : "hover:bg-neutral-800"
        }`}
        title="なろう/カクヨム記法を取り込む"
      >
        記法
      </button>

      {workId ? <LayoutPanel workId={workId} /> : null}

      {message && (
        <span className="ml-2 max-w-[24rem] truncate text-[10px] text-neutral-400" title={message}>
          {message}
        </span>
      )}

      {autoOpen && (
        <div className="absolute left-4 top-full z-20 mt-1 w-80 border border-neutral-700 bg-neutral-900 p-3 shadow-lg">
          <p className="text-[11px] font-semibold text-neutral-200">自動ルビ・圏点</p>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
            選んだ付け方で、選択範囲に辞書ルビと自動圏点を振ります。作品の世界観用語・人物名の読みも使います。
          </p>
          {presets === null ? (
            <p className="mt-2 text-[10px] text-neutral-500">読み込み中…</p>
          ) : presets.length === 0 ? (
            <p className="mt-2 text-[10px] text-amber-400">
              プリセットがありません。/works/{workId}/ruby で登録してください。
            </p>
          ) : (
            <>
              <select
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                className="mt-2 w-full border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 outline-none focus:border-emerald-600"
              >
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                    {preset.workId ? "(この作品専用)" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-neutral-500">{presetHint}</p>
              <div className="mt-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void applyAutoAnnotation()}
                  disabled={busy !== null}
                  className="bg-emerald-600 px-2 py-1 text-[11px] text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
                >
                  選択範囲に適用
                </button>
                <a
                  href={`/works/${workId}/ruby`}
                  className="px-2 py-1 text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
                >
                  付け方を登録・編集
                </a>
              </div>
            </>
          )}
        </div>
      )}

      {notationOpen && (
        <div className="absolute left-4 top-full z-20 mt-1 w-96 border border-neutral-700 bg-neutral-900 p-3 shadow-lg">
          <p className="text-[11px] font-semibold text-neutral-200">記法の取り込み</p>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
            `|漢字《かんじ》`（ルビ）と `《《強調》》`（圏点）を解釈して mark に変換します。本文を選択していればその範囲を置き換えます。
          </p>
          <div className="mt-2 flex gap-1">
            {(["narou", "kakuyomu"] as NotationStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setNotationStyle(style)}
                className={`px-2 py-1 text-[11px] transition-colors ${
                  notationStyle === style
                    ? "bg-emerald-700 text-white"
                    : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                }`}
              >
                {NOTATION_STYLE_LABEL[style]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void readClipboardNotation()}
              className="ml-auto px-2 py-1 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800"
            >
              クリップボードから読む
            </button>
          </div>
          <textarea
            value={notationText}
            onChange={(e) => setNotationText(e.target.value)}
            rows={6}
            placeholder={"|魔法《まほう》で《《戦う》》"}
            className="mt-2 w-full resize-y border border-neutral-700 bg-neutral-800 px-2 py-1 font-mono text-[11px] outline-none focus:border-emerald-600"
          />
          <div className="mt-2 flex items-center gap-1">
            <button
              type="button"
              onClick={importNotation}
              className="bg-emerald-600 px-2 py-1 text-[11px] text-white transition-colors hover:bg-emerald-500"
            >
              取り込む
            </button>
            <button
              type="button"
              onClick={() => setNotationOpen(false)}
              className="px-2 py-1 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-800"
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      {rubyInput && (
        <div className="absolute left-16 top-full z-10 mt-1 flex gap-1 border border-neutral-700 bg-neutral-900 p-2 shadow-lg">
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
            className="w-40 border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs outline-none focus:border-emerald-600"
            autoFocus
          />
          <button
            type="button"
            onClick={() => {
              applyRuby(rubyText);
              setRubyInput(false);
            }}
            className="bg-emerald-600 px-2 py-1 text-xs text-white transition-colors hover:bg-emerald-500"
          >
            適用
          </button>
        </div>
      )}
    </div>
  );
});
