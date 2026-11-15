import { describe, expect, it } from "vitest";
import { looksLikeNotation } from "./detect";

describe("looksLikeNotation", () => {
  it("明示ルビ(半角パイプ)を記法とみなす", () => {
    expect(looksLikeNotation("|魔法《まほう》で戦う")).toBe(true);
  });

  it("明示ルビ(全角パイプ)を記法とみなす", () => {
    expect(looksLikeNotation("｜魔法《まほう》で戦う")).toBe(true);
  });

  it("圏点《《》》を記法とみなす", () => {
    expect(looksLikeNotation("ここが《《大事》》なところ")).toBe(true);
  });

  it("なろうの自動ルビ(漢字+カタカナ)を記法とみなす", () => {
    expect(looksLikeNotation("魔法《まほう》を使う")).toBe(true);
  });

  it("カクヨム指定では自動ルビを記法とみなさない", () => {
    expect(looksLikeNotation("魔法《まほう》を使う", "kakuyomu")).toBe(false);
  });

  it("かぎ括弧としての《》は変換しない", () => {
    expect(looksLikeNotation("彼は《本》を読んだ")).toBe(false);
  });

  it("ルビの読みがひらがなでも明示ルビなら記法とみなす", () => {
    expect(looksLikeNotation("|扉《とびら》を開ける")).toBe(true);
  });

  it("普通の文章・空文字は変換しない", () => {
    expect(looksLikeNotation("普通の文章です。")).toBe(false);
    expect(looksLikeNotation("")).toBe(false);
    expect(looksLikeNotation("《》")).toBe(false);
  });
});
