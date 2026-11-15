import { describe, expect, it } from "vitest";
import {
  DEFAULT_KATAKANA_DICTIONARY,
  containsLatin,
  englishToKatakana,
  katakanaForWord,
} from "./katakana";

describe("englishToKatakana: 英字以外の素通し", () => {
  it("日本語・数字・記号・空白をそのまま残す", () => {
    expect(englishToKatakana("こんにちは、世界！")).toBe("こんにちは、世界！");
    expect(englishToKatakana("1234 !?-+/")).toBe("1234 !?-+/");
    expect(englishToKatakana("")).toBe("");
    expect(englishToKatakana("　全角スペース")).toBe("　全角スペース");
  });

  it("改行や句読点を保ったまま英単語だけを変換する", () => {
    expect(englishToKatakana("Harry\nRon")).toBe("ハリー\nロン");
    expect(englishToKatakana("Hello, world!")).toBe("ハロー, ワールド!");
  });

  it("ハイフンで繋がれた語はそれぞれ変換する", () => {
    expect(englishToKatakana("dark-night")).toBe("ダーク-ナイト");
  });
});

describe("englishToKatakana: 全角英字", () => {
  it("全角英字も半角と同じように変換する", () => {
    expect(englishToKatakana("ＤＲＡＧＯＮ")).toBe("ドラゴン");
    expect(englishToKatakana("Ａｌｉｃｅ")).toBe("アリス");
    expect(englishToKatakana("ｄｒａｇｏｎ ａｎｄ ｋｎｉｇｈｔ")).toBe("ドラゴン アンド ナイト");
  });
});

describe("englishToKatakana: 組み込み辞書", () => {
  const cases: Array<[string, string]> = [
    // ファンタジー語彙
    ["dragon", "ドラゴン"],
    ["sword", "ソード"],
    ["knight", "ナイト"],
    ["magic", "マジック"],
    ["castle", "キャッスル"],
    ["wizard", "ウィザード"],
    ["potion", "ポーション"],
    ["queen", "クイーン"],
    ["king", "キング"],
    ["shield", "シールド"],
    ["monster", "モンスター"],
    ["shadow", "シャドウ"],
    ["light", "ライト"],
    ["night", "ナイト"],
    ["moon", "ムーン"],
    ["star", "スター"],
    ["forest", "フォレスト"],
    // 人物名・地名
    ["alice", "アリス"],
    ["harry", "ハリー"],
    ["hermione", "ハーマイオニー"],
    ["gandalf", "ガンダルフ"],
    ["hogwarts", "ホグワーツ"],
    // 基本語
    ["world", "ワールド"],
    ["hello", "ハロー"],
    ["thanks", "サンクス"],
    ["people", "ピープル"],
    ["system", "システム"],
    ["beautiful", "ビューティフル"],
  ];

  it.each(cases)("%s → %s", (input, expected) => {
    expect(englishToKatakana(input)).toBe(expected);
    expect(DEFAULT_KATAKANA_DICTIONARY[input]).toBe(expected);
  });

  it("大文字・小文字を区別しない", () => {
    expect(englishToKatakana("Dragon")).toBe("ドラゴン");
    expect(englishToKatakana("DRAGON")).toBe("ドラゴン");
  });

  it("辞書にある語の複数形も自然に読む", () => {
    expect(englishToKatakana("dragons")).toBe("ドラゴンズ");
    expect(englishToKatakana("swords")).toBe("ソードズ");
  });
});

describe("englishToKatakana: 綴り規則", () => {
  const cases: Array<[string, string]> = [
    // 無音 e(直前の母音を長音化)
    ["cake", "ケイク"],
    ["time", "タイム"],
    ["note", "ノート"],
    ["name", "ネーム"],
    ["life", "ライフ"],
    ["time", "タイム"],
    ["home", "ホーム"],
    ["smile", "スマイル"],
    ["stone", "ストーン"],
    // 子音 + le
    ["little", "リットル"],
    ["simple", "シンプル"],
    ["apple", "アップル"],
    ["middle", "ミッドル"],
    // -ed
    ["played", "プレイド"],
    ["wanted", "ワンテッド"],
    ["called", "コールド"],
    // -ing
    ["dancing", "ダンシング"],
    ["singing", "シンギング"],
    ["running", "ランニング"],
    ["thing", "シング"],
    // ダイグラフ
    ["ship", "シップ"],
    ["this", "ディス"],
    ["that", "ザット"],
    ["three", "スリー"],
    ["church", "チャーチ"],
    ["ghost", "ゴースト"],
    ["phone", "フォーン"],
    ["quick", "クイック"],
    ["right", "ライト"],
    ["bright", "ブライト"],
    ["watch", "ワッチ"],
    ["bridge", "ブリッジ"],
    ["lamb", "ラム"],
    // -tion / -sion
    ["action", "アクション"],
    ["fiction", "フィクション"],
    ["motion", "モーション"],
    ["vision", "ヴィジョン"],
    // 母音ダイグラフ
    ["rain", "レイン"],
    ["day", "デイ"],
    ["voice", "ヴォイス"],
    ["boy", "ボーイ"],
    ["house", "ハウス"],
    ["cloud", "クラウド"],
    ["sound", "サウンド"],
    ["book", "ブック"],
    ["good", "グッド"],
    ["room", "ルーム"],
    ["blue", "ブルー"],
    ["new", "ニュー"],
    ["few", "フュー"],
    ["snow", "スノウ"],
    ["head", "ヘッド"],
    ["bread", "ブレッド"],
    ["cool", "クール"],
    ["walk", "ウォーク"],
    ["talk", "トーク"],
    ["small", "スモール"],
    // r 音性母音
    ["star", "スター"],
    ["dark", "ダーク"],
    ["car", "カー"],
    ["her", "ハー"],
    ["water", "ウォーター"],
    ["bird", "バード"],
    ["girl", "ガール"],
    ["first", "ファースト"],
    ["turn", "ターン"],
    ["born", "ボーン"],
    // 語尾の y
    ["happy", "ハッピー"],
    ["story", "ストーリー"],
    // その他
    ["eight", "エイト"],
    ["could", "クッド"],
    ["would", "ウッド"],
    ["should", "シュッド"],
    ["bought", "ボート"],
  ];

  it.each(cases)("%s → %s", (input, expected) => {
    expect(englishToKatakana(input)).toBe(expected);
  });

  it("同じ入力には常に同じ出力を返す", () => {
    const first = englishToKatakana("Xylophone of the Zephyr");
    expect(englishToKatakana("Xylophone of the Zephyr")).toBe(first);
  });
});

describe("englishToKatakana: 文全体", () => {
  it("複数語・句読点入りの文を変換する", () => {
    expect(englishToKatakana("Alice found a dragon in the old castle.")).toBe(
      "アリス ファウンド ア ドラゴン イン ザ オルド キャッスル.",
    );
  });

  it("日本語と混在しても英単語だけ変換する", () => {
    expect(englishToKatakana("彼は dragon を倒した。")).toBe("彼は ドラゴン を倒した。");
  });
});

describe("englishToKatakana: 辞書オプション", () => {
  it("dictionary で組み込み辞書を上書きできる", () => {
    expect(englishToKatakana("Dragon", { dictionary: { dragon: "ドラゴーン" } })).toBe(
      "ドラゴーン",
    );
  });

  it("dictionary に新しい語を追加できる", () => {
    expect(englishToKatakana("Zephyr", { dictionary: { zephyr: "ゼフィル" } })).toBe("ゼフィル");
  });

  it("大文字キーで渡しても小文字辞書として扱う", () => {
    expect(englishToKatakana("Dragon", { dictionary: { DRAGON: "ドラゴーン" } })).toBe("ドラゴーン");
  });
});

describe("katakanaForWord", () => {
  it("1語を綴り規則だけで変換する", () => {
    expect(katakanaForWord("dragon")).toBe("ドラゴン");
    expect(katakanaForWord("note")).toBe("ノート");
  });
});

describe("containsLatin", () => {
  it("半角英字を検出する", () => {
    expect(containsLatin("abc")).toBe(true);
    expect(containsLatin("日本語 mixed")).toBe(true);
  });

  it("全角英字を検出する", () => {
    expect(containsLatin("ＡＢＣ")).toBe(true);
  });

  it("英字以外だけなら false", () => {
    expect(containsLatin("日本語と123と記号！")).toBe(false);
    expect(containsLatin("")).toBe(false);
  });
});
