import { describe, expect, it } from "vitest";
import { normalizeSplitText, splitText } from "./distribute-rule";

describe("splitText: 見出し検出", () => {
  it("空文字・空白のみは空配列を返す", () => {
    expect(splitText("")).toEqual([]);
    expect(splitText("   \n\n \u3000\n")).toEqual([]);
    expect(splitText("第1話")).toHaveLength(1);
  });

  it("「第N話」を見出しとして分割する", () => {
    const segments = splitText(
      "第1話 出会い\n\n朝の駅で二人は出会った。\n\n第2話 再会\n\n三日後、同じ場所で再会した。",
    );
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({ title: "第1話 出会い", body: "朝の駅で二人は出会った。" });
    expect(segments[1]).toEqual({ title: "第2話 再会", body: "三日後、同じ場所で再会した。" });
  });

  it("漢数字・章・節・部・幕も見出しとして扱う", () => {
    const segments = splitText("第一章 始まり\n\n本文A\n\n第三節 転機\n\n本文B\n\n第二部 旅\n\n本文C");
    expect(segments.map((s) => s.title)).toEqual(["第一章 始まり", "第三節 転機", "第二部 旅"]);
    expect(segments.map((s) => s.body)).toEqual(["本文A", "本文B", "本文C"]);
  });

  it("Markdown 見出しは # を除去してタイトルにする", () => {
    const segments = splitText("## 序盤の戦い\n\n本文A\n\n# 終盤\n\n本文B");
    expect(segments.map((s) => s.title)).toEqual(["序盤の戦い", "終盤"]);
  });

  it("行頭の ◆◇■ などを見出しとして検出する", () => {
    const segments = splitText("◆ 旅立ち\n\n本文A\n\n■決戦\n\n本文B");
    expect(segments.map((s) => s.title)).toEqual(["旅立ち", "決戦"]);
  });

  it("前後が空行の短い独立行を見出しにする(会話文は除外)", () => {
    const segments = splitText("序章\n\n彼は黙っていた。\n\n幕間\n\n「行こう」\n\n終幕\n\n全てが終わった。");
    expect(segments.map((s) => s.title)).toEqual(["序章", "幕間", "終幕"]);
    const second = segments[1];
    expect(second?.body).toBe("「行こう」");
  });

  it("空行に挟まれていない短い行は見出しにしない", () => {
    const text = "一行目の文章です\n短い行\n三行目の文章です";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("detectHeadings: false のときは見出し行も本文として扱う", () => {
    const text = "第1話 出会い\n\n本文A";
    expect(splitText(text, { detectHeadings: false })).toEqual([{ title: "", body: text }]);
  });

  // 仕様変更: 本文が空になる境界は作らないため、連続する見出しは1つにまとめる。
  it("見出しだけの入力は空セクションを作らず1つの見出しにまとめる", () => {
    expect(splitText("第1話")).toEqual([{ title: "第1話", body: "" }]);
    expect(splitText("第1話\n\n第2話")).toEqual([{ title: "第1話 第2話", body: "" }]);
  });

  it("見出しより前の本文はタイトルなしの要素になる", () => {
    const segments = splitText("前置きの文章。\n\n第1話 出会い\n\n本文A");
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({ title: "", body: "前置きの文章。" });
    expect(segments[1]).toEqual({ title: "第1話 出会い", body: "本文A" });
  });
});

describe("splitText: 分割モードと最大文字数", () => {
  it("mode: blank は空行区切りで分割する", () => {
    const segments = splitText("一\n\n二\n\n三", { mode: "blank" });
    expect(segments).toEqual([
      { title: "", body: "一" },
      { title: "", body: "二" },
      { title: "", body: "三" },
    ]);
  });

  it("mode: chars は文末優先で最大文字数以内に切る", () => {
    const text = "あいうえお。かきくけこ。さしすせそ。";
    const segments = splitText(text, { mode: "chars", maxCharsPerUnit: 10 });
    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) {
      expect(Array.from(segment.body).length).toBeLessThanOrEqual(10);
      expect(segment.body.endsWith("。")).toBe(true);
    }
    expect(segments.map((s) => s.body).join("")).toBe(text);
  });

  it("文末が無い場合は文字数で強制分割する", () => {
    const text = "あ".repeat(25);
    const segments = splitText(text, { mode: "chars", maxCharsPerUnit: 10 });
    expect(segments.map((s) => Array.from(s.body).length)).toEqual([10, 10, 5]);
    expect(segments.map((s) => s.body).join("")).toBe(text);
  });

  it("見出し付きの長文は続きのタイトルに連番を付ける", () => {
    const segments = splitText(`# 第一話\n\n${"い".repeat(25)}`, { maxCharsPerUnit: 10 });
    expect(segments.map((s) => s.title)).toEqual(["第一話", "第一話(続き2)", "第一話(続き3)"]);
    expect(segments.map((s) => s.body).join("")).toBe("い".repeat(25));
  });

  it("絵文字などのサロゲートペアを壊さない", () => {
    const text = "🌙".repeat(12);
    const segments = splitText(text, { mode: "chars", maxCharsPerUnit: 5 });
    expect(segments.map((s) => Array.from(s.body).length)).toEqual([5, 5, 2]);
    for (const segment of segments) {
      expect(segment.body.length % 2).toBe(0);
    }
    expect(segments.map((s) => s.body).join("")).toBe(text);
  });
});

describe("splitText: 過分割の回帰防止", () => {
  it("台詞だけの短い行は空行に挟まれていても見出しにしない", () => {
    const text = "「行こう」\n\n「うん」\n\n彼は静かに頷いた。";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("空行に挟まれた短い地の文は見出しにしない", () => {
    const text = "静かな夜だった\n\n彼は目を閉じた\n\n朝が来る";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("本文中の「※注釈」「★重要」では分割しない", () => {
    const text = "本文A\n※注釈\n本文B\n★重要\n本文C";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("空行に挟まれた「※注釈」「★評価」も注記として本文に残す", () => {
    const text = "本文A\n\n※注釈\n\n本文B\n\n★評価\n\n本文C";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("数字だけ・記号だけの短い行は見出しにしない", () => {
    const text = "本文A\n\n１２３\n\n―――\n\n本文B";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("本文中に「第2話」を含む行では分割しない", () => {
    const text = "彼はそう言って笑った。第2話の感想をここに書く。\n\n次の段落。";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("行頭でも「第2話の〜」のような本文は見出しにしない", () => {
    const text = "第2話の感想を書く。\n\n本文だけの段落。";
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("40文字を超える「第N話」行は見出しにしない", () => {
    const text = `第1話 ${"あ".repeat(40)}\n\n本文。`;
    expect(splitText(text)).toEqual([{ title: "", body: text }]);
  });

  it("連続する見出しは1つの見出しにまとめ、空セクションを作らない", () => {
    const segments = splitText(
      "第一章 始まり\n第一話 出会い\n\n朝の駅で出会った。\n\n第二話 再会\n\n三日後、同じ場所で再会した。",
    );
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({ title: "第一章 始まり 第一話 出会い", body: "朝の駅で出会った。" });
    expect(segments[1]).toEqual({ title: "第二話 再会", body: "三日後、同じ場所で再会した。" });
  });

  it("見出しだけが続く入力でも空セクションを作らない", () => {
    expect(splitText("第一章\n\n第一話\n\n本文A。")).toEqual([
      { title: "第一章 第一話", body: "本文A。" },
    ]);
  });

  it("前書き・後書き・あとがき・キャプションは本文に含める", () => {
    const text =
      "第1話 出会い\n\n前書き\n\n本文A。\n\n（後書き）\n\nキャプション\n\n次回もよろしく。\n\n※あとがき\n\nおわり。";
    const segments = splitText(text);
    expect(segments).toHaveLength(1);
    expect(segments[0]?.title).toBe("第1話 出会い");
    const body = segments[0]?.body ?? "";
    expect(body).toContain("前書き");
    expect(body).toContain("（後書き）");
    expect(body).toContain("キャプション");
    expect(body).toContain("※あとがき");
  });

  it("正しい見出し(第1話・# 第一章・◆序章)では従来どおり分割する", () => {
    const segments = splitText("# 第一章\n\n本文A\n\n第1話 出会い\n\n本文B\n\n◆序章\n\n本文C");
    expect(segments.map((s) => s.title)).toEqual(["第一章", "第1話 出会い", "序章"]);
    expect(segments.map((s) => s.body)).toEqual(["本文A", "本文B", "本文C"]);
  });
});

describe("normalizeSplitText", () => {
  it("CRLF と BOM を正規化する", () => {
    expect(normalizeSplitText("\uFEFF第1話\r\n本文\r\n")).toBe("第1話\n本文\n");
  });

  it("CRLF の入力でも見出しを検出できる", () => {
    const segments = splitText("第1話 出会い\r\n\r\n本文A\r\n\r\n第2話 再会\r\n\r\n本文B");
    expect(segments.map((s) => s.title)).toEqual(["第1話 出会い", "第2話 再会"]);
    expect(segments.map((s) => s.body)).toEqual(["本文A", "本文B"]);
  });
});
