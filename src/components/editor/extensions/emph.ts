import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    emph: {
      /** 圏点(ゴマ点)を切り替える */
      toggleEmph: () => ReturnType;
    };
  }
}

/**
 * 圏点: 横書きでは文字の上に点を付けて描画する(CSS text-emphasis)。
 */
export const EmphMark = Mark.create({
  name: "emph",
  inclusive: false,

  addAttributes() {
    return {
      style: { default: "dot" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-emph]" }];
  },

  renderHTML({ mark, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-emph": mark.attrs.style }), 0];
  },

  addCommands() {
    return {
      toggleEmph:
        () =>
        ({ commands }) =>
          commands.toggleMark("emph"),
    };
  },
});
