import { describe, expect, it } from "vitest";
import { annotateSegments, annotateText, matchesRubyStyle, mergeDictionary, segmentsToPlainText } from "./annotate";
import type { AnnotatedSegment, EmphStyle, RubyPreset, RubyRuleEntry, RubyStyle } from "./types";

function makePreset(input: {
  rubyStyle?: RubyStyle;
  emphStyle?: EmphStyle;
  dictionary?: RubyRuleEntry[];
  emphWords?: string[];
  maxRubyLength?: number;
} = {}): RubyPreset {
  return {
    id: "preset-1",
    workId: null,
    name: "テスト",
    rubyStyle: input.rubyStyle ?? "kanji",
    emphStyle: input.emphStyle ?? "dot",
    rules: {
      dictionary: input.dictionary ?? [],
      emphWords: input.emphWords ?? [],
      maxRubyLength: input.maxRubyLength ?? 8,
    },
  };
}

describe("matchesRubyStyle", () => {
  it("文字種ごとに対象判定する", () => {
    expect(matchesRubyStyle("世界", "kanji")).toBe(true);
    expect(matchesRubyStyle("世界", "katakana")).toBe(false);
    expect(matchesRubyStyle("ゴブリン", "katakana")).toBe(true);
    expect(matchesRubyStyle("ゴブリン", "kanji")).toBe(false);
    expect(matchesRubyStyle("dragon", "latin")).toBe(true);
    expect(matchesRubyStyle("dragon", "kanji")).toBe(false);
    expect(matchesRubyStyle("dragon", "all")).toBe(true);
    expect(matchesRubyStyle("", "all")).toBe(false);
  });
});

describe("mergeDictionary", () => {
  it("extraTerms が同じ表記なら優先し、無意味な項目は捨てる", () => {
    const merged = mergeDictionary(
      [
        { surface: "世界", ruby: "せかい" },
        { surface: "空", ruby: "" },
        { surface: "同じ", ruby: "同じ" },
      ],
      [{ surface: "世界", ruby: "せかいかん" }],
    );
    expect(merged.get("世界")).toBe("せかいかん");
    expect(merged.has("空")).toBe(false);
    expect(merged.has("同じ")).toBe(false);
  });
});

describe("annotateSegments", () => {
  it("(1) 辞書の語にルビを振る", () => {
    const preset = makePreset({ dictionary: [{ surface: "今日", ruby: "きょう" }] });
    expect(annotateText("今日は晴れ", preset)).toEqual([
      { text: "今日", ruby: "きょう" },
      { text: "は晴れ" },
    ]);
  });

  it("(2) 最長一致で辞書を適用する", () => {
    const preset = makePreset({
      dictionary: [
        { surface: "世界", ruby: "せかい" },
        { surface: "世界観", ruby: "せかいかん" },
      ],
      maxRubyLength: 8,
    });
    expect(annotateText("世界観が広がる", preset)).toEqual([
      { text: "世界観", ruby: "せかいかん" },
      { text: "が広がる" },
    ]);
  });

  it("(3) 既存のルビは尊重して上書きしない", () => {
    const preset = makePreset({ dictionary: [{ surface: "世界", ruby: "せかい" }] });
    const input: AnnotatedSegment[] = [{ text: "世界", ruby: "よ" }];
    expect(annotateSegments(input, preset)).toEqual([{ text: "世界", ruby: "よ" }]);
  });

  it("(4) emphWords に一致した箇所へ圏点を付ける", () => {
    const preset = makePreset({ emphWords: ["まさか"] });
    expect(annotateText("まさか、そうか", preset)).toEqual([
      { text: "まさか", emph: true },
      { text: "、そうか" },
    ]);
  });

  it("(5) emphStyle が none なら圏点を付けない", () => {
    const preset = makePreset({ emphStyle: "none", emphWords: ["まさか"] });
    expect(annotateText("まさか、そうか", preset)).toEqual([{ text: "まさか、そうか" }]);
  });

  it("(6) rubyStyle=kanji では英字の辞書項目を適用しない", () => {
    const preset = makePreset({
      rubyStyle: "kanji",
      dictionary: [{ surface: "AI", ruby: "エーアイ" }],
    });
    expect(annotateText("AIが支配する", preset)).toEqual([{ text: "AIが支配する" }]);
  });

  it("(7) rubyStyle=latin では英字の辞書項目を適用する", () => {
    const preset = makePreset({
      rubyStyle: "latin",
      dictionary: [{ surface: "AI", ruby: "エーアイ" }],
    });
    expect(annotateText("AIが支配する", preset)).toEqual([
      { text: "AI", ruby: "エーアイ" },
      { text: "が支配する" },
    ]);
  });

  it("(8) rubyStyle=katakana ではカタカナ語にルビを振る", () => {
    const dictionary = [{ surface: "ゴブリン", ruby: "ごぶりん" }];
    expect(annotateText("ゴブリンの群れ", makePreset({ rubyStyle: "katakana", dictionary }))).toEqual([
      { text: "ゴブリン", ruby: "ごぶりん" },
      { text: "の群れ" },
    ]);
    expect(annotateText("ゴブリンの群れ", makePreset({ rubyStyle: "kanji", dictionary }))).toEqual([
      { text: "ゴブリンの群れ" },
    ]);
  });

  it("(9) rubyStyle=all なら漢字と英字の両方にルビを振る", () => {
    const preset = makePreset({
      rubyStyle: "all",
      dictionary: [
        { surface: "世界", ruby: "せかい" },
        { surface: "AI", ruby: "エーアイ" },
      ],
    });
    expect(annotateText("世界のAI", preset)).toEqual([
      { text: "世界", ruby: "せかい" },
      { text: "の" },
      { text: "AI", ruby: "エーアイ" },
    ]);
  });

  it("(10) maxRubyLength を超える基底にはルビを振らない", () => {
    const dictionary = [{ surface: "世界観", ruby: "せかいかん" }];
    expect(annotateText("世界観", makePreset({ dictionary, maxRubyLength: 2 }))).toEqual([
      { text: "世界観" },
    ]);
    expect(annotateText("世界観", makePreset({ dictionary, maxRubyLength: 3 }))).toEqual([
      { text: "世界観", ruby: "せかいかん" },
    ]);
  });

  it("(11) extraTerms はプリセット辞書より優先される", () => {
    const preset = makePreset({ dictionary: [{ surface: "世界", ruby: "せかい" }] });
    expect(annotateText("世界の終わり", preset, [{ surface: "世界", ruby: "よ" }])).toEqual([
      { text: "世界", ruby: "よ" },
      { text: "の終わり" },
    ]);
  });

  it("(12) extraTerms はプリセット辞書に無い語も追加する", () => {
    // extraTerms も rubyStyle の対象判定は受けるため、カタカナ名は all で検証する
    const preset = makePreset({ rubyStyle: "all", dictionary: [{ surface: "今日", ruby: "きょう" }] });
    expect(annotateText("今日はアカネと会う", preset, [{ surface: "アカネ", ruby: "あかね" }])).toEqual([
      { text: "今日", ruby: "きょう" },
      { text: "は" },
      { text: "アカネ", ruby: "あかね" },
      { text: "と会う" },
    ]);
  });

  it("(13) 同じ語が複数回出てもすべてに適用し、本文は欠落しない", () => {
    const preset = makePreset({ dictionary: [{ surface: "今日", ruby: "きょう" }] });
    const result = annotateText("今日も今日とて", preset);
    expect(result).toEqual([
      { text: "今日", ruby: "きょう" },
      { text: "も" },
      { text: "今日", ruby: "きょう" },
      { text: "とて" },
    ]);
    expect(segmentsToPlainText(result)).toBe("今日も今日とて");
  });

  it("(14) 句読点・記号・数字を壊さない", () => {
    const preset = makePreset({ dictionary: [{ surface: "扉", ruby: "とびら" }] });
    const text = "「扉」を開けた。3回、ため息。";
    expect(segmentsToPlainText(annotateText(text, preset))).toBe(text);
  });

  it("(15) 既存の emph を壊さない", () => {
    const preset = makePreset({ dictionary: [{ surface: "扉", ruby: "とびら" }] });
    const input: AnnotatedSegment[] = [{ text: "扉を開けた", emph: true }];
    expect(annotateSegments(input, preset)).toEqual([
      { text: "扉", ruby: "とびら", emph: true },
      { text: "を開けた", emph: true },
    ]);
  });

  it("(16) 空配列を渡すと空配列を返す", () => {
    expect(annotateSegments([], makePreset())).toEqual([]);
  });

  it("(17) 空文字セグメントはそのまま残す", () => {
    const preset = makePreset({ dictionary: [{ surface: "扉", ruby: "とびら" }] });
    expect(annotateSegments([{ text: "" }, { text: "扉" }], preset)).toEqual([
      { text: "" },
      { text: "扉", ruby: "とびら" },
    ]);
  });

  it("(18) 辞書が空なら何も変えない", () => {
    const segments: AnnotatedSegment[] = [{ text: "静かな夜だった" }];
    expect(annotateSegments(segments, makePreset())).toEqual([{ text: "静かな夜だった" }]);
  });

  it("(19) 圏点語とルビ語が混在しても両方付く", () => {
    const preset = makePreset({
      dictionary: [{ surface: "扉", ruby: "とびら" }],
      emphWords: ["開けた"],
    });
    expect(annotateText("扉を開けた", preset)).toEqual([
      { text: "扉", ruby: "とびら" },
      { text: "を" },
      { text: "開けた", emph: true },
    ]);
  });

  it("(20) ルビが表記と同一の辞書項目は無視する", () => {
    const preset = makePreset({ dictionary: [{ surface: "扉", ruby: "扉" }] });
    expect(annotateText("扉を開けた", preset)).toEqual([{ text: "扉を開けた" }]);
  });
});
