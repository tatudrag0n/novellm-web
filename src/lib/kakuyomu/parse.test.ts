import { describe, expect, it } from "vitest";
import { kakuyomuZipToSegments, parseKakuyomuAbout, parseKakuyomuEpisode } from "./parse";

const ABOUT_FULL = `タイトル 転生した令嬢は最強です
作者名 山田太郎
連載状態 連載中
ジャンル 異世界ファンタジー
キャッチコピー 最強令嬢の無双録
紹介文の行数 3
紹介文
1行目
2行目
3行目
タグ
- 異世界ファンタジー
- 恋愛
イメージカラー #336699
作成日時 2026-04-23 20:33:05（+09:00）
更新日時 2026-04-23 20:34:04（+09:00）
文字数（公開済みのみ） 12345
文字数（下書き含む） 12678
目次
第1話 出会い
第2話 再会`;

const EPISODE_FULL = `【タイトル】
第1話 出会い

【公開状態】
公開

【作成日時】
2026-04-23 20:33:05（+09:00）

【更新日時】
2026-04-23 20:34:04（+09:00）

【文字数】
6,242文字

【本文（6行）】
　本文1行目

本文2行目
【注意】
【本文（999行）】
本文3行目
`;

describe("parseKakuyomuAbout", () => {
  it("項目名で判定して作品情報を取り出す", () => {
    const about = parseKakuyomuAbout(ABOUT_FULL);
    expect(about.title).toBe("転生した令嬢は最強です");
    expect(about.authorName).toBe("山田太郎");
    expect(about.genre).toBe("異世界ファンタジー");
    expect(about.catchphrase).toBe("最強令嬢の無双録");
    expect(about.description).toBe("1行目\n2行目\n3行目");
    expect(about.tags).toEqual(["異世界ファンタジー", "恋愛"]);
    expect(about.toc).toEqual(["第1話 出会い", "第2話 再会"]);
  });

  it("項目の出現順が変わっても項目名で判定する", () => {
    const about = parseKakuyomuAbout(
      [
        "目次",
        "第1話 出会い",
        "第2話 再会",
        "第3話 決戦",
        "タグ",
        "- 恋愛",
        "作者名 山田太郎",
        "紹介文",
        "あらすじ1",
        "あらすじ2",
        "タイトル 転生した令嬢は最強です",
      ].join("\n"),
    );
    expect(about.toc).toEqual(["第1話 出会い", "第2話 再会", "第3話 決戦"]);
    expect(about.tags).toEqual(["恋愛"]);
    expect(about.authorName).toBe("山田太郎");
    expect(about.description).toBe("あらすじ1\nあらすじ2");
    expect(about.title).toBe("転生した令嬢は最強です");
  });

  it("紹介文の行数どおりに紹介文を切り出す", () => {
    const about = parseKakuyomuAbout(
      ["タイトル 作品", "紹介文", "1行目", "2行目", "3行目", "紹介文の行数 2", "タグ", "- 恋愛"].join("\n"),
    );
    expect(about.description).toBe("1行目\n2行目");
    expect(about.tags).toEqual(["恋愛"]);
  });

  it("欠落している項目は空文字・空配列", () => {
    const about = parseKakuyomuAbout("タイトル 作品名だけ");
    expect(about.title).toBe("作品名だけ");
    expect(about.authorName).toBe("");
    expect(about.genre).toBe("");
    expect(about.catchphrase).toBe("");
    expect(about.description).toBe("");
    expect(about.tags).toEqual([]);
    expect(about.toc).toEqual([]);
  });

  it("空文字・BOM 付きでも壊れない", () => {
    expect(parseKakuyomuAbout("")).toEqual({
      title: "",
      authorName: "",
      genre: "",
      serialStatus: "",
      lengthType: null,
      catchphrase: "",
      description: "",
      tags: [],
      toc: [],
    });
    expect(parseKakuyomuAbout("\uFEFFタイトル 作品\r\n作者名 作者").authorName).toBe("作者");
  });

  it("長編/短編の明示と連載状態を読み取り、無ければ推定しない", () => {
    const short = parseKakuyomuAbout("タイトル 短い話\n連載状態 完結済\n作品種別 短編\nジャンル ラブコメ");
    expect(short.lengthType).toBe("short");
    expect(short.serialStatus).toBe("完結済");
    expect(short.genre).toBe("ラブコメ");
    const long = parseKakuyomuAbout("タイトル 長い話\n連載状態 連載中（長編）");
    expect(long.lengthType).toBe("long");
    const unknown = parseKakuyomuAbout("タイトル 不明\n連載状態 連載中");
    expect(unknown.lengthType).toBeNull();
  });

  it("紹介文の値が同じ行から始まっても読み取れる", () => {
    const about = parseKakuyomuAbout("紹介文 1行目\n2行目\nタグ\n- 恋愛");
    expect(about.description).toBe("1行目\n2行目");
    expect(about.tags).toEqual(["恋愛"]);
  });
});

describe("parseKakuyomuEpisode", () => {
  it("【本文（N行）】以降をそのまま本文として取り出す", () => {
    const episode = parseKakuyomuEpisode(EPISODE_FULL);
    expect(episode.title).toBe("第1話 出会い");
    expect(episode.published).toBe("公開");
    // 先頭の全角スペース・本文中の空行・本文中の【…】を保ち、末尾の余分な改行だけ落とす
    expect(episode.body).toBe("　本文1行目\n\n本文2行目\n【注意】\n【本文（999行）】\n本文3行目");
  });

  it("タイトル見出しの直後に空行があっても題名を取れる", () => {
    const episode = parseKakuyomuEpisode(
      "【タイトル】\n\n第3話 決戦\n\n【本文（1行）】\n本文です。\n",
    );
    expect(episode.title).toBe("第3話 決戦");
    expect(episode.body).toBe("本文です。");
  });

  it("タイトルが無い・空なら空文字", () => {
    expect(parseKakuyomuEpisode("【本文（1行）】\n本文").title).toBe("");
    expect(parseKakuyomuEpisode("【タイトル】\n\n【本文（1行）】\n本文").title).toBe("");
    expect(parseKakuyomuEpisode("").title).toBe("");
  });

  it("未知の見出しが増えても壊れない", () => {
    const episode = parseKakuyomuEpisode(
      [
        "【タイトル】",
        "第1話 出会い",
        "【予約公開日時】",
        "2026-05-01 00:00:00（+09:00）",
        "【公開状態】",
        "予約公開",
        "【本文（1行）】",
        "本文だけ",
      ].join("\n"),
    );
    expect(episode.title).toBe("第1話 出会い");
    expect(episode.published).toBe("予約公開");
    expect(episode.body).toBe("本文だけ");
  });

  it("【本文】見出しが無ければ本文は空", () => {
    const episode = parseKakuyomuEpisode("【タイトル】\n第1話 出会い\n【公開状態】\n下書き");
    expect(episode.title).toBe("第1話 出会い");
    expect(episode.body).toBe("");
    expect(episode.published).toBe("下書き");
  });

  it("公開状態が無ければ null", () => {
    const episode = parseKakuyomuEpisode("【タイトル】\n第1話\n【本文（1行）】\n本文");
    expect(episode.published).toBeNull();
  });
});

function episodeText(title: string, bodyLines: string[]): string {
  return [
    "【タイトル】",
    title,
    "",
    "【公開状態】",
    "公開",
    "",
    `【本文（${bodyLines.length}行）】`,
    ...bodyLines,
    "",
  ].join("\n");
}

describe("kakuyomuZipToSegments", () => {
  it("話番号の昇順に並べ、about.txt も読む", () => {
    const result = kakuyomuZipToSegments([
      { name: "episode_0002.txt", text: episodeText("第2話 再会", ["2話の本文"]) },
      { name: "about.txt", text: ABOUT_FULL },
      { name: "episode_0001.txt", text: episodeText("第1話 出会い", ["1話の本文"]) },
      { name: "episode_0010.txt", text: episodeText("第10話 決戦", ["10話の本文"]) },
    ]);
    expect(result.about.title).toBe("転生した令嬢は最強です");
    expect(result.segments.map((segment) => segment.title)).toEqual([
      "第1話 出会い",
      "第2話 再会",
      "第10話 決戦",
    ]);
    expect(result.segments[0].body).toBe("1話の本文");
  });

  it("本文が空の話は除外し、題名が空なら第N話にする", () => {
    const result = kakuyomuZipToSegments([
      { name: "episode_0001.txt", text: episodeText("第1話 出会い", ["本文あり"]) },
      { name: "episode_0002.txt", text: episodeText("第2話 空", []) },
      { name: "episode_0003.txt", text: episodeText("", ["題名なしの本文"]) },
    ]);
    expect(result.segments.map((segment) => segment.title)).toEqual(["第1話 出会い", "第3話"]);
    expect(result.segments[1].body).toBe("題名なしの本文");
  });

  it("about.txt が無ければ about は空、関係ないファイルは無視する", () => {
    const result = kakuyomuZipToSegments([
      { name: "episode_0001.txt", text: episodeText("第1話", ["本文"]) },
      { name: "readme.md", text: "これは関係ないファイル" },
      { name: "work_0001.txt", text: "これは話ではない" },
    ]);
    expect(result.about).toEqual({
      title: "",
      authorName: "",
      genre: "",
      serialStatus: "",
      lengthType: null,
      catchphrase: "",
      description: "",
      tags: [],
      toc: [],
    });
    expect(result.segments).toHaveLength(1);
  });

  it("サブディレクトリ配下や大文字の about.txt、バックスラッシュ区切りも探す", () => {
    const result = kakuyomuZipToSegments([
      { name: "backup/ABOUT.TXT", text: "タイトル 作品名\n作者名 作者名" },
      { name: "backup\\episode_0001.txt", text: episodeText("第1話 出会い", ["本文"]) },
    ]);
    expect(result.about.title).toBe("作品名");
    expect(result.about.authorName).toBe("作者名");
    expect(result.segments).toHaveLength(1);
  });

  it("話のファイルが無ければ segments は空", () => {
    expect(kakuyomuZipToSegments([]).segments).toEqual([]);
    expect(kakuyomuZipToSegments([{ name: "about.txt", text: ABOUT_FULL }]).segments).toEqual([]);
  });
});

describe("実際のバックアップ形式と公開状態", () => {
  const ABOUT_REAL = `【タイトル】
短い話

【作者名】
竜龍（@tatudrag0n）

【連載状態】
完結済

【ジャンル】
現代ドラマ

【キャッチコピー】
つかみ

【紹介文（2行）】
あらすじ1行目
あらすじ2行目

【タグ】
- オルゴール
- 短編

【目次】
1. 短い話
`;

  function ep(status: string, publishedAt?: string): string {
    return [
      "【タイトル】",
      "第1話",
      "",
      "【公開状態】",
      status,
      "",
      ...(publishedAt ? ["【公開日時】", publishedAt, ""] : []),
      "【本文（1行）】",
      "本文です。",
      "",
    ].join("\n");
  }

  it("【見出し】形式の about.txt を読める（紹介文の行数括弧・短編タグ含む）", () => {
    const about = parseKakuyomuAbout(ABOUT_REAL);
    expect(about.title).toBe("短い話");
    expect(about.genre).toBe("現代ドラマ");
    expect(about.description).toBe("あらすじ1行目\nあらすじ2行目");
    expect(about.tags).toEqual(["オルゴール", "短編"]);
    expect(about.lengthType).toBe("short");
    expect(about.serialStatus).toBe("完結済");
  });

  it("公開済は公開、下書きは非公開、予約公開は未来の publishAt 付きで取り込む", () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const futureText = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")} 18:00:00（+09:00）`;
    const result = kakuyomuZipToSegments([
      { name: "about.txt", text: ABOUT_REAL },
      { name: "episode_0001.txt", text: ep("公開済", "2026-07-02 18:00:18（+09:00）") },
      { name: "episode_0002.txt", text: ep("下書き") },
      { name: "episode_0003.txt", text: ep("予約公開", futureText) },
      { name: "episode_0004.txt", text: ep("予約公開") },
    ]);
    expect(result.segments.map((seg) => seg.visibility)).toEqual([
      "public",
      "private",
      "public",
      "private",
    ]);
    expect(result.segments[0].publishAt).toBeNull();
    expect(result.segments[1].publishAt).toBeNull();
    expect(result.segments[2].publishAt).not.toBeNull();
    expect(new Date(result.segments[2].publishAt!).getTime()).toBeGreaterThan(Date.now());
    expect(result.segments.map((seg) => seg.sourceStatus)).toEqual([
      "公開済",
      "下書き",
      "予約公開",
      "予約公開",
    ]);
  });
});
