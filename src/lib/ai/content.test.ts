import { describe, expect, it } from "vitest";
import { messageContentToString } from "./content";

describe("messageContentToString", () => {
  it("文字列はそのまま返す", () => {
    expect(messageContentToString("こんにちは")).toBe("こんにちは");
    expect(messageContentToString("")).toBe("");
  });

  it("null / undefined / 欠落は空文字になる", () => {
    expect(messageContentToString(null)).toBe("");
    expect(messageContentToString(undefined)).toBe("");
    expect(messageContentToString({})).toBe("");
    expect(messageContentToString(42)).toBe("");
  });

  it("コンテンツパーツ配列を結合する", () => {
    expect(
      messageContentToString([
        { type: "text", text: "こんにちは" },
        { type: "text", text: "世界" },
      ]),
    ).toBe("こんにちは世界");
  });

  it("配列内の文字列パーツや text 以外のパーツも落とさず処理する", () => {
    expect(messageContentToString(["あ", { type: "text", text: "い" }, { type: "image" }])).toBe(
      "あい",
    );
  });

  it("配列でも文字列でもない値は trim 系エラーにならず空文字になる", () => {
    // 以前は配列のまま .trim() され "trim is not a function" で落ちていた
    expect(() => messageContentToString([{ text: 1 }])).not.toThrow();
    expect(messageContentToString([{ text: 1 }])).toBe("");
  });
});
