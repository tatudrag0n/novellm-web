import { describe, expect, it } from "vitest";
import {
  LOCAL_FORMAT_EXAMPLES,
  LOCAL_FORMAT_RULES,
  applyLocalFormat,
  detectLocalFormat,
  isBlankLine,
  normalizeNewlines,
} from "./format";

describe("detectLocalFormat: 空行を整える系", () => {
  it("「空行を整える」は blank-lines", () => {
    expect(detectLocalFormat("空行を整える")).toBe("blank-lines");
    expect(detectLocalFormat("空行を整えて")).toBe("blank-lines");
    expect(detectLocalFormat("空行を整えてください")).toBe("blank-lines");
  });

  it("「空白行を詰めて」は blank-lines", () => {
    expect(detectLocalFormat("空白行を詰めて")).toBe("blank-lines");
    expect(detectLocalFormat("余分な空白行を詰める")).toBe("blank-lines");
  });

  it("「段落の間を1行に」は blank-lines", () => {
    expect(detectLocalFormat("段落の間を1行に")).toBe("blank-lines");
    expect(detectLocalFormat("段落の間を1行あけて")).toBe("blank-lines");
    expect(detectLocalFormat("段落と段落の間を1行に揃えて")).toBe("blank-lines");
  });

  it("ひらがな表記でも検出する", () => {
    expect(detectLocalFormat("くうぎょうをととのえて")).toBe("blank-lines");
    expect(detectLocalFormat("くうはくぎょうをつめて")).toBe("blank-lines");
  });
});

describe("detectLocalFormat: 空行を削除する系", () => {
  it("「空行を全部消して」は remove-blank-lines", () => {
    expect(detectLocalFormat("空行を全部消して")).toBe("remove-blank-lines");
    expect(detectLocalFormat("空行をすべて削除")).toBe("remove-blank-lines");
    expect(detectLocalFormat("空行を全て取り除く")).toBe("remove-blank-lines");
  });

  it("「空行をなくして」は remove-blank-lines", () => {
    expect(detectLocalFormat("空行をなくして")).toBe("remove-blank-lines");
    expect(detectLocalFormat("空白行を無くす")).toBe("remove-blank-lines");
  });

  it("「空行を入れて」は追加の指示なので AI に回す(null)", () => {
    expect(detectLocalFormat("空行を入れて")).toBeNull();
  });
});

describe("detectLocalFormat: 字下げ系", () => {
  it("「字下げして」「行頭を下げて」は indent", () => {
    expect(detectLocalFormat("字下げして")).toBe("indent");
    expect(detectLocalFormat("字下げしてください")).toBe("indent");
    expect(detectLocalFormat("行頭を下げて")).toBe("indent");
    expect(detectLocalFormat("行頭を一段下げる")).toBe("indent");
  });

  it("「行頭に全角スペースを入れる」「インデントして」は indent", () => {
    expect(detectLocalFormat("行頭に全角スペースを入れる")).toBe("indent");
    expect(detectLocalFormat("インデントして")).toBe("indent");
    expect(detectLocalFormat("いんでんとして")).toBe("indent");
    expect(detectLocalFormat("いんでんとをそろえる")).toBe("unindent");
  });

  it("「字下げを外して」「行頭を上げて」は unindent", () => {
    expect(detectLocalFormat("字下げを外して")).toBe("unindent");
    expect(detectLocalFormat("字下げを解除")).toBe("unindent");
    expect(detectLocalFormat("行頭を上げて")).toBe("unindent");
    expect(detectLocalFormat("インデントを削除")).toBe("unindent");
    expect(detectLocalFormat("行頭を揃えて")).toBe("unindent");
  });
});

describe("detectLocalFormat: 行末の空白系", () => {
  it("「行末の空白を消して」は trim-spaces(空行の指示より優先)", () => {
    expect(detectLocalFormat("行末の空白を消して")).toBe("trim-spaces");
    expect(detectLocalFormat("行末のスペースを削除")).toBe("trim-spaces");
    expect(detectLocalFormat("各行の行末の空白を取り除く")).toBe("trim-spaces");
  });

  it("「末尾の空白」「余分な空白」は trim-spaces", () => {
    expect(detectLocalFormat("末尾の空白を取り除く")).toBe("trim-spaces");
    expect(detectLocalFormat("余分な空白を削除")).toBe("trim-spaces");
  });
});

describe("detectLocalFormat: 改行の結合系", () => {
  it("「段落内の不要な改行を結合」は join-lines", () => {
    expect(detectLocalFormat("段落内の不要な改行を結合")).toBe("join-lines");
    expect(detectLocalFormat("段落の中の余分な改行を結合して")).toBe("join-lines");
    expect(detectLocalFormat("改行をつなげて")).toBe("join-lines");
    expect(detectLocalFormat("折り返しを直して")).toBe("join-lines");
  });

  it("「改行を入れて」は結合ではないので AI に回す(null)", () => {
    expect(detectLocalFormat("改行を入れて")).toBeNull();
  });
});

describe("detectLocalFormat: 表記ゆれ・英語混在・非該当", () => {
  it("全角英字・大文字小文字を吸収する", () => {
    expect(detectLocalFormat("ＩＮＤＥＮＴ")).toBe("indent");
    expect(detectLocalFormat("Indent the lines")).toBe("indent");
    expect(detectLocalFormat("UNINDENT")).toBe("unindent");
  });

  it("英語の言い回しを検出する", () => {
    expect(detectLocalFormat("remove blank lines")).toBe("remove-blank-lines");
    expect(detectLocalFormat("collapse blank lines")).toBe("blank-lines");
    expect(detectLocalFormat("trim trailing spaces")).toBe("trim-spaces");
    expect(detectLocalFormat("join lines")).toBe("join-lines");
  });

  it("日本語と英語の混在指示でも検出する", () => {
    expect(detectLocalFormat("段落下げを indent して")).toBe("indent");
    expect(detectLocalFormat("blank lines を詰めて")).toBe("blank-lines");
  });

  it("句読点や空白が入っていても検出する", () => {
    expect(detectLocalFormat("空行 を 詰めて")).toBe("blank-lines");
    expect(detectLocalFormat("行末の空白を消して、それから整えて")).toBe("trim-spaces");
  });

  it("ローカル整形で扱えない指示は null", () => {
    expect(detectLocalFormat("")).toBeNull();
    expect(detectLocalFormat("   ")).toBeNull();
    expect(detectLocalFormat("敬語に直して")).toBeNull();
    expect(detectLocalFormat("もっと面白くして")).toBeNull();
    expect(detectLocalFormat("一人称を三人称に変えて")).toBeNull();
    expect(detectLocalFormat("誤字を直して")).toBeNull();
  });
});

describe("LOCAL_FORMAT_EXAMPLES", () => {
  it("UI に出す例はすべてローカル整形で処理できる", () => {
    expect(LOCAL_FORMAT_EXAMPLES.length).toBeGreaterThan(0);
    for (const example of LOCAL_FORMAT_EXAMPLES) {
      expect(detectLocalFormat(example)).not.toBeNull();
    }
  });

  it("ルール一覧は 6 種類", () => {
    expect(LOCAL_FORMAT_RULES).toHaveLength(6);
  });
});

describe("applyLocalFormat: blank-lines", () => {
  it("連続する空行を 1 行にまとめる", () => {
    expect(applyLocalFormat("一行目\n\n\n\n二行目", "blank-lines")).toBe("一行目\n\n二行目");
  });

  it("文頭・文末の余分な空行を削除する", () => {
    expect(applyLocalFormat("\n\n\n本文\n\n\n", "blank-lines")).toBe("本文\n");
    expect(applyLocalFormat("\n\n本文", "blank-lines")).toBe("本文");
  });

  it("空行が 1 つだけなら変えない", () => {
    expect(applyLocalFormat("一行目\n\n二行目", "blank-lines")).toBe("一行目\n\n二行目");
  });
});

describe("applyLocalFormat: trim-spaces", () => {
  it("行末の半角・全角空白を削除する(行頭は残す)", () => {
    expect(applyLocalFormat("　あ　\nい  \n\tう\t\n", "trim-spaces")).toBe("　あ\nい\n\tう\n");
  });

  it("空白だけの行は空行になる", () => {
    expect(applyLocalFormat("あ\n   \nい", "trim-spaces")).toBe("あ\n\nい");
  });
});

describe("applyLocalFormat: indent / unindent", () => {
  it("空行以外の各行頭に全角スペースを 1 つ付ける", () => {
    expect(applyLocalFormat("あ\n\nい", "indent")).toBe("　あ\n\n　い");
  });

  it("既に字下げ済みの行は二重にしない(冪等)", () => {
    const once = applyLocalFormat("あ\nい", "indent");
    expect(applyLocalFormat(once, "indent")).toBe(once);
  });

  it("全角スペースだけの行は空行として触らない", () => {
    expect(applyLocalFormat("あ\n　\nい", "indent")).toBe("　あ\n　\n　い");
  });

  it("行頭の全角・半角スペースとタブをすべて削除する", () => {
    expect(applyLocalFormat("　　あ\n　い\n\tう\n  え", "unindent")).toBe("あ\nい\nう\nえ");
  });

  it("字下げと解除は往復できる", () => {
    const source = "あ\nい\n\nう";
    expect(applyLocalFormat(applyLocalFormat(source, "indent"), "unindent")).toBe(source);
  });
});

describe("applyLocalFormat: remove-blank-lines", () => {
  it("空行をすべて削除する", () => {
    expect(applyLocalFormat("あ\n\nい\n\n\nう\n", "remove-blank-lines")).toBe("あ\nい\nう\n");
  });
});

describe("applyLocalFormat: join-lines", () => {
  it("段落内の折り返し改行を結合する", () => {
    expect(applyLocalFormat("これは\nテストです。", "join-lines")).toBe("これはテストです。");
  });

  it("句点の後ろの改行は残す", () => {
    expect(applyLocalFormat("あ。\nい。", "join-lines")).toBe("あ。\nい。");
  });

  it("会話文の頭の改行は残す", () => {
    expect(applyLocalFormat("彼は言った。\n「行くよ」", "join-lines")).toBe(
      "彼は言った。\n「行くよ」",
    );
    expect(applyLocalFormat("彼は\n「行くよ」", "join-lines")).toBe("彼は\n「行くよ」");
  });

  it("空行(段落の切れ目)は残す", () => {
    expect(applyLocalFormat("あ\nい\n\nう\nえ", "join-lines")).toBe("あい\n\nうえ");
  });

  it("英字同士をつなぐときだけ半角スペースを入れる", () => {
    expect(applyLocalFormat("Hello\nworld", "join-lines")).toBe("Hello world");
  });
});

describe("applyLocalFormat: 改行コードと末尾改行", () => {
  it("CRLF を LF に正規化する", () => {
    expect(applyLocalFormat("あ\r\nい\r\n", "trim-spaces")).toBe("あ\nい\n");
  });

  it("単独の CR も LF に正規化する", () => {
    expect(applyLocalFormat("あ\rい", "trim-spaces")).toBe("あ\nい");
  });

  it("末尾改行の有無を保つ", () => {
    expect(applyLocalFormat("あ\n\n\nい", "blank-lines")).toBe("あ\n\nい");
    expect(applyLocalFormat("あ\n\n\nい\n", "blank-lines")).toBe("あ\n\nい\n");
  });

  it("空文字は空文字のまま", () => {
    expect(applyLocalFormat("", "blank-lines")).toBe("");
    expect(applyLocalFormat("", "indent")).toBe("");
    expect(applyLocalFormat("", "remove-blank-lines")).toBe("");
  });

  it("空行だけの本文は空文字になる", () => {
    expect(applyLocalFormat("\n", "blank-lines")).toBe("");
    expect(applyLocalFormat("\n\n\n", "blank-lines")).toBe("");
    expect(applyLocalFormat("\n\n", "remove-blank-lines")).toBe("");
  });
});

describe("ヘルパー", () => {
  it("isBlankLine は全角スペースだけの行も空行とみなす", () => {
    expect(isBlankLine("")).toBe(true);
    expect(isBlankLine("　")).toBe(true);
    expect(isBlankLine("  \t")).toBe(true);
    expect(isBlankLine("　あ")).toBe(false);
  });

  it("normalizeNewlines は CRLF / CR を LF にする", () => {
    expect(normalizeNewlines("a\r\nb\rc")).toBe("a\nb\nc");
    expect(normalizeNewlines("a\nb")).toBe("a\nb");
  });
});
