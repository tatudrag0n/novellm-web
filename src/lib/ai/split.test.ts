import { describe, expect, it } from "vitest";
import { locateSections, normalizeSplitPoints } from "./split";

describe("normalizeSplitPoints", () => {
  it("配列形式の分割案を受け取る", () => {
    expect(normalizeSplitPoints([{ title: "第1話", firstLine: "朝が来た。" }])).toEqual([
      { title: "第1話", firstLine: "朝が来た。" },
    ]);
  });

  it("sections プロパティ形式を受け取る", () => {
    expect(normalizeSplitPoints({ sections: [{ title: " 第2話 ", firstLine: " 夜だった。 " }] })).toEqual([
      { title: "第2話", firstLine: "夜だった。" },
    ]);
  });

  it("タイトルが無ければ 無題 にする", () => {
    expect(normalizeSplitPoints([{ firstLine: "始まり。" }])).toEqual([
      { title: "無題", firstLine: "始まり。" },
    ]);
  });

  it("firstLine が無い要素・壊れた要素は捨てる", () => {
    expect(
      normalizeSplitPoints([{ title: "A" }, { title: "B", firstLine: "" }, null, "text", { firstLine: "本文。" }]),
    ).toEqual([{ title: "無題", firstLine: "本文。" }]);
  });

  it("オブジェクトでも配列でもない入力は空配列", () => {
    expect(normalizeSplitPoints(null)).toEqual([]);
    expect(normalizeSplitPoints("無効")).toEqual([]);
    expect(normalizeSplitPoints({ plan: [] })).toEqual([]);
  });
});

describe("locateSections", () => {
  const TEXT = "第1話 出発\n朝が来た。旅に出る。\n第2話 到着\n夜だった。町が見える。";

  it("先頭行を元に本文を切り出す(本文を取りこぼさない)", () => {
    const sections = locateSections(TEXT, [
      { title: "第1話", firstLine: "朝が来た。" },
      { title: "第2話", firstLine: "夜だった。" },
    ]);
    expect(sections).toEqual([
      { title: "第1話", body: "第1話 出発\n朝が来た。旅に出る。\n" },
      { title: "第2話", body: "第2話 到着\n夜だった。町が見える。" },
    ]);
    expect(sections.map((section) => section.body).join("")).toBe(TEXT);
  });

  it("本文に無い firstLine は捨てる", () => {
    const sections = locateSections(TEXT, [
      { title: "第1話", firstLine: "朝が来た。" },
      { title: "存在しない", firstLine: "そんな文はない。" },
    ]);
    expect(sections).toHaveLength(1);
    expect(sections[0].body).toBe(TEXT);
  });

  it("最初の境界が本文途中なら先頭から含める", () => {
    const sections = locateSections(TEXT, [{ title: "第1話", firstLine: "夜だった。" }]);
    expect(sections).toHaveLength(1);
    expect(sections[0].body).toBe(TEXT);
  });

  it("順序が逆の分割案は無視する", () => {
    const sections = locateSections(TEXT, [
      { title: "後", firstLine: "夜だった。" },
      { title: "前", firstLine: "朝が来た。" },
    ]);
    expect(sections.map((section) => section.title)).toEqual(["後"]);
  });

  it("分割案が空なら空配列", () => {
    expect(locateSections(TEXT, [])).toEqual([]);
    expect(locateSections("", [{ title: "A", firstLine: "あ" }])).toEqual([]);
  });
});
