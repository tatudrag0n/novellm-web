import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    ruby: {
      /** ルビを設定する(基底 = 現在の選択範囲のテキスト) */
      setRuby: (text: string) => ReturnType;
      /** ルビ mark を切り替える(解除含む) */
      toggleRuby: () => ReturnType;
    };
  }
}

/**
 * ルビ: mark で囲んだテキストが基底、attrs.text がルビ文字。
 * 基底を編集しても mark が追従する。
 */
export const RubyMark = Mark.create({
  name: "ruby",
  inclusive: false,

  addAttributes() {
    return {
      text: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-ruby]" }];
  },

  renderHTML({ mark, HTMLAttributes }) {
    return [
      "ruby",
      mergeAttributes(HTMLAttributes),
      ["span", 0],
      ["rt", { contenteditable: "false" }, mark.attrs.text],
    ];
  },

  addCommands() {
    return {
      setRuby:
        (text) =>
        ({ commands }) =>
          commands.setMark("ruby", { text }),
      toggleRuby:
        () =>
        ({ commands }) =>
          commands.toggleMark("ruby"),
    };
  },
});
