/**
 * 決定的な英語 → カタカナ読み変換。
 *
 * 設計方針:
 * - AI を使わない純関数。同じ入力には常に同じ出力を返す。
 * - 組み込み辞書(よく出る名前・ファンタジー語彙)を最優先で引き、無ければ綴り規則で変換する。
 * - 英字の連続だけを 1 単語として扱い、日本語・数字・記号・空白・改行はそのまま素通しする。
 * - 全角英字は NFKC で半角へ正規化してから変換する。
 *
 * 綴り規則で扱う主なパターン:
 * - ダイグラフ: th / sh / ch / ph / wh / gh / ck / qu / ng / kn / wr / mb
 * - 母音ダイグラフ: ee / ea / oo / ou / oa / ai / ay / oi / oy / au / aw / ew / ow / ie / ei
 * - r 音性母音: ar / er / ir / ur / or
 * - 語尾: -tion / -sion / -cial / -ight / -ould / -alk / -all / -ook / -ood / -ool / -oon
 * - 無音 e(直前の母音を長音化)、子音+le(-le → ル)、-ed / -ing 語尾、重子音(促音)
 *
 * あくまで読みの「近似」であり、辞書に無い不規則語は綴りどおりの読みになる。
 * 固有名詞などは `dictionary` オプションで上書きする。
 */

export interface KatakanaOptions {
  /** 組み込み辞書へ追加・上書きする辞書。キーは小文字の英単語。 */
  dictionary?: Record<string, string>;
}

const LATIN = /[A-Za-z\uFF21-\uFF3A\uFF41-\uFF5A]/;

/** 英字(全角含む)を含むかどうか。 */
export function containsLatin(text: string): boolean {
  return LATIN.test(text);
}

// ---------------------------------------------------------------------------
// 組み込み辞書
// ---------------------------------------------------------------------------

/**
 * よく出る名前・ファンタジー語彙・基本語の読み。
 * 辞書は綴り規則より優先される。
 */
export const DEFAULT_KATAKANA_DICTIONARY: Readonly<Record<string, string>> = {
  // 人物名
  alice: "アリス",
  arthur: "アーサー",
  aslan: "アスラン",
  bob: "ボブ",
  carol: "キャロル",
  david: "デイビッド",
  draco: "ドラコ",
  edward: "エドワード",
  emma: "エマ",
  frank: "フランク",
  frodo: "フロド",
  gandalf: "ガンダルフ",
  george: "ジョージ",
  ginny: "ジニー",
  harry: "ハリー",
  helen: "ヘレン",
  henry: "ヘンリー",
  hermione: "ハーマイオニー",
  jack: "ジャック",
  james: "ジェームズ",
  jane: "ジェーン",
  john: "ジョン",
  kate: "ケイト",
  legolas: "レゴラス",
  leia: "レイア",
  leo: "レオ",
  lucas: "ルーカス",
  luke: "ルーク",
  luna: "ルナ",
  margaret: "マーガレット",
  mary: "メアリー",
  michael: "マイケル",
  nora: "ノラ",
  oliver: "オリバー",
  paul: "ポール",
  peter: "ピーター",
  ron: "ロン",
  rose: "ローズ",
  sam: "サム",
  sarah: "サラ",
  snape: "スネイプ",
  sophie: "ソフィー",
  thomas: "トーマス",
  tom: "トム",
  vader: "ベイダー",
  victor: "ヴィクター",
  william: "ウィリアム",
  // 地名・固有名詞
  hogwarts: "ホグワーツ",
  mordor: "モルドール",
  narnia: "ナルニア",
  rivendell: "リベンデル",
  shire: "シャイア",
  // ファンタジー語彙
  dragon: "ドラゴン",
  sword: "ソード",
  knight: "ナイト",
  magic: "マジック",
  wizard: "ウィザード",
  witch: "ウィッチ",
  sorcerer: "ソーサラー",
  mage: "メイジ",
  castle: "キャッスル",
  kingdom: "キングダム",
  king: "キング",
  queen: "クイーン",
  prince: "プリンス",
  princess: "プリンセス",
  lord: "ロード",
  lady: "レディ",
  shield: "シールド",
  armor: "アーマー",
  arrow: "アロー",
  bow: "ボウ",
  dagger: "ダガー",
  spear: "スピア",
  lance: "ランス",
  axe: "アックス",
  hammer: "ハンマー",
  potion: "ポーション",
  spell: "スペル",
  curse: "カース",
  priest: "プリースト",
  cleric: "クレリック",
  rogue: "ローグ",
  ranger: "レンジャー",
  bard: "バード",
  warrior: "ウォリアー",
  soldier: "ソルジャー",
  guard: "ガード",
  monster: "モンスター",
  demon: "デーモン",
  devil: "デビル",
  angel: "エンジェル",
  god: "ゴッド",
  goddess: "ゴッデス",
  spirit: "スピリット",
  soul: "ソウル",
  ghost: "ゴースト",
  undead: "アンデッド",
  zombie: "ゾンビ",
  vampire: "ヴァンパイア",
  werewolf: "ウェアウルフ",
  elf: "エルフ",
  dwarf: "ドワーフ",
  orc: "オーク",
  goblin: "ゴブリン",
  troll: "トロール",
  giant: "ジャイアント",
  beast: "ビースト",
  serpent: "サーペント",
  phoenix: "フェニックス",
  unicorn: "ユニコーン",
  griffin: "グリフォン",
  titan: "タイタン",
  realm: "レルム",
  empire: "エンパイア",
  dungeon: "ダンジョン",
  tower: "タワー",
  gate: "ゲート",
  door: "ドア",
  ship: "シップ",
  treasure: "トレジャー",
  crystal: "クリスタル",
  jewel: "ジュエル",
  crown: "クラウン",
  throne: "スローン",
  royal: "ロイヤル",
  holy: "ホーリー",
  sacred: "セイクリッド",
  ancient: "エンシェント",
  eternal: "エターナル",
  silent: "サイレント",
  crimson: "クリムゾン",
  scarlet: "スカーレット",
  golden: "ゴールデン",
  // 自然・世界
  world: "ワールド",
  earth: "アース",
  forest: "フォレスト",
  mountain: "マウンテン",
  river: "リバー",
  sea: "シー",
  sky: "スカイ",
  star: "スター",
  moon: "ムーン",
  sun: "サン",
  wind: "ウィンド",
  fire: "ファイア",
  water: "ウォーター",
  ice: "アイス",
  thunder: "サンダー",
  lightning: "ライトニング",
  shadow: "シャドウ",
  light: "ライト",
  darkness: "ダークネス",
  night: "ナイト",
  dream: "ドリーム",
  fate: "フェイト",
  destiny: "デスティニー",
  hope: "ホープ",
  love: "ラブ",
  fear: "フィアー",
  wisdom: "ウィズダム",
  power: "パワー",
  journey: "ジャーニー",
  adventure: "アドベンチャー",
  story: "ストーリー",
  tale: "テイル",
  legend: "レジェンド",
  hero: "ヒーロー",
  heroine: "ヒロイン",
  villain: "ヴィラン",
  quest: "クエスト",
  battle: "バトル",
  war: "ウォー",
  peace: "ピース",
  gold: "ゴールド",
  silver: "シルバー",
  iron: "アイアン",
  steel: "スチール",
  // 基本語
  hello: "ハロー",
  good: "グッド",
  morning: "モーニング",
  evening: "イブニング",
  thanks: "サンクス",
  thank: "サンク",
  please: "プリーズ",
  sorry: "ソーリー",
  yes: "イエス",
  no: "ノー",
  hi: "ハイ",
  bye: "バイ",
  name: "ネーム",
  time: "タイム",
  life: "ライフ",
  death: "デス",
  heart: "ハート",
  mind: "マインド",
  eye: "アイ",
  hand: "ハンド",
  face: "フェイス",
  voice: "ヴォイス",
  song: "ソング",
  music: "ミュージック",
  book: "ブック",
  page: "ページ",
  pen: "ペン",
  window: "ウィンドウ",
  room: "ルーム",
  house: "ハウス",
  city: "シティ",
  village: "ヴィレッジ",
  town: "タウン",
  country: "カントリー",
  people: "ピープル",
  friend: "フレンド",
  family: "ファミリー",
  father: "ファーザー",
  mother: "マザー",
  brother: "ブラザー",
  sister: "シスター",
  child: "チャイルド",
  boy: "ボーイ",
  girl: "ガール",
  man: "マン",
  woman: "ウーマン",
  school: "スクール",
  teacher: "ティーチャー",
  student: "スチューデント",
  system: "システム",
  cheese: "チーズ",
  food: "フード",
  word: "ワード",
  work: "ワーク",
  summer: "サマー",
  winter: "ウィンター",
  beautiful: "ビューティフル",
  the: "ザ",
  and: "アンド",
  with: "ウィズ",
  from: "フロム",
  that: "ザット",
  this: "ディス",
  there: "ゼア",
  here: "ヒア",
  now: "ナウ",
  again: "アゲイン",
  always: "オールウェイズ",
  never: "ネバー",
  forever: "フォーエバー",
};

// ---------------------------------------------------------------------------
// 綴り規則
// ---------------------------------------------------------------------------

type VowelKey = "a" | "i" | "u" | "e" | "o";
type Row = readonly [string, string, string, string, string];

const VOWEL_INDEX: Record<VowelKey, number> = { a: 0, i: 1, u: 2, e: 3, o: 4 };

interface ConsonantToken {
  kind: "cons";
  row: Row;
  /** 母音が続かなかったときに補うかな */
  fallback: string;
  /** 次の子音が来たときに補うかな(既定は fallback) */
  beforeConsonant?: string;
  /** 綴りの母音字が a/o/u のときに使う行(c の硬音など) */
  hardRow?: Row;
  /** 拗音(ユー系)のときに使う行(f/h/v の フュー など) */
  yoonRow?: Row;
}

interface VowelToken {
  kind: "vowel";
  /** 直前の子音が無いときの表記 */
  standalone: string;
  /** 直前の子音と結合するときの母音(この母音の行を使う) */
  pair: VowelKey;
  /** 結合時に後ろへ足すかな(長音・二重母音の後半) */
  extra: string;
  /** もともとの母音字(c の硬軟の判定に使う) */
  spelled: VowelKey;
  /** 拗音として扱うか(ew / 長音の u) */
  yoon?: boolean;
}

interface LiteralToken {
  kind: "literal";
  kana: string;
}

/** 直前の子音を無音化して固定のかなを出す(-tion / -sion 用) */
interface CombineToken {
  kind: "combine";
  kana: string;
}

interface SokuonToken {
  kind: "sokuon";
}

/** -ing 語尾。直前の子音があれば「C + イング」、無ければ「イング」 */
interface IngToken {
  kind: "ing";
}

/** -ed 語尾。直前の子音があれば「C + エッド」、無ければ「ド」 */
interface EdToken {
  kind: "ed";
}

type Token =
  | ConsonantToken
  | VowelToken
  | LiteralToken
  | CombineToken
  | SokuonToken
  | IngToken
  | EdToken;

const cons = (row: Row, fallback: string, extra?: Partial<ConsonantToken>): ConsonantToken => ({
  kind: "cons",
  row,
  fallback,
  ...extra,
});
const vowel = (
  standalone: string,
  pair: VowelKey,
  extra = "",
  spelled: VowelKey = pair,
  yoon = false,
): VowelToken => ({ kind: "vowel", standalone, pair, extra, spelled, yoon });
const lit = (kana: string): LiteralToken => ({ kind: "literal", kana });
const combine = (kana: string): CombineToken => ({ kind: "combine", kana });
const SOKUON: SokuonToken = { kind: "sokuon" };
const ING: IngToken = { kind: "ing" };
const ED: EdToken = { kind: "ed" };

const ROW_K: Row = ["カ", "キ", "ク", "ケ", "コ"];
const ROW_G: Row = ["ガ", "ギ", "グ", "ゲ", "ゴ"];
const ROW_S: Row = ["サ", "シ", "ス", "セ", "ソ"];
const ROW_Z: Row = ["ザ", "ジ", "ズ", "ゼ", "ゾ"];
const ROW_T: Row = ["タ", "チ", "ツ", "テ", "ト"];
const ROW_D: Row = ["ダ", "ジ", "ドゥ", "デ", "ド"];
const ROW_N: Row = ["ナ", "ニ", "ヌ", "ネ", "ノ"];
const ROW_H: Row = ["ハ", "ヒ", "フ", "ヘ", "ホ"];
const ROW_H_YOON: Row = ["ハ", "ヒ", "ヒ", "ヘ", "ホ"];
const ROW_B: Row = ["バ", "ビ", "ブ", "ベ", "ボ"];
const ROW_P: Row = ["パ", "ピ", "プ", "ペ", "ポ"];
const ROW_M: Row = ["マ", "ミ", "ム", "メ", "モ"];
const ROW_R: Row = ["ラ", "リ", "ル", "レ", "ロ"];
const ROW_L: Row = ["ラ", "リ", "ル", "レ", "ロ"];
const ROW_F: Row = ["ファ", "フィ", "フ", "フェ", "フォ"];
const ROW_F_YOON: Row = ["ファ", "フ", "フ", "フェ", "フォ"];
const ROW_V: Row = ["ヴァ", "ヴィ", "ヴ", "ヴェ", "ヴォ"];
const ROW_V_YOON: Row = ["ヴァ", "ヴ", "ヴ", "ヴェ", "ヴォ"];
const ROW_W: Row = ["ワ", "ウィ", "ウ", "ウェ", "ウォ"];
const ROW_Y: Row = ["ヤ", "イ", "ユ", "イェ", "ヨ"];
const ROW_J: Row = ["ジャ", "ジ", "ジュ", "ジェ", "ジョ"];
/** c は e/i の前でだけ軟音(サ行相当)、それ以外は硬音(カ行) */
const ROW_C_SOFT: Row = ["サ", "シ", "ス", "セ", "ソ"];
const ROW_C_HARD: Row = ["カ", "キ", "ク", "ケ", "コ"];
const ROW_Q: Row = ["ク", "ク", "ク", "ク", "ク"];
const ROW_X: Row = ["クサ", "クシ", "クス", "クセ", "クソ"];
const ROW_CH: Row = ["チャ", "チ", "チュ", "チェ", "チョ"];
const ROW_SH: Row = ["シャ", "シ", "シュ", "シェ", "ショ"];
const ROW_TH: Row = ["サ", "シ", "ス", "セ", "ソ"];
const ROW_PH: Row = ["ファ", "フィ", "フ", "フェ", "フォ"];
const ROW_WH: Row = ["ワ", "ウィ", "ウ", "ウェ", "ウォ"];

/** 単子音 */
const SINGLE_CONS: Record<string, ConsonantToken> = {
  b: cons(ROW_B, "ブ"),
  c: cons(ROW_C_SOFT, "ク", { hardRow: ROW_C_HARD }),
  d: cons(ROW_D, "ド"),
  f: cons(ROW_F, "フ", { yoonRow: ROW_F_YOON }),
  g: cons(ROW_G, "グ"),
  h: cons(ROW_H, "フ", { yoonRow: ROW_H_YOON }),
  j: cons(ROW_J, "ジ"),
  k: cons(ROW_K, "ク"),
  l: cons(ROW_L, "ル"),
  m: cons(ROW_M, "ム", { beforeConsonant: "ン" }),
  n: cons(ROW_N, "ン"),
  p: cons(ROW_P, "プ"),
  q: cons(ROW_Q, "ク"),
  r: cons(ROW_R, "ル"),
  s: cons(ROW_S, "ス"),
  t: cons(ROW_T, "ト"),
  v: cons(ROW_V, "ヴ", { yoonRow: ROW_V_YOON }),
  w: cons(ROW_W, "ウ"),
  x: cons(ROW_X, "クス"),
  y: cons(ROW_Y, "イ"),
  z: cons(ROW_Z, "ズ"),
};

/** 単母音(短母音) */
const SHORT_VOWELS: Record<string, VowelToken> = {
  a: vowel("ア", "a"),
  e: vowel("エ", "e"),
  i: vowel("イ", "i"),
  o: vowel("オ", "o"),
  u: vowel("ウ", "u"),
};

/** 単母音(無音 e で長音化したもの) */
const LONG_VOWELS: Record<string, VowelToken> = {
  a: vowel("エイ", "e", "イ", "a"),
  e: vowel("イー", "i", "ー", "e"),
  i: vowel("アイ", "a", "イ", "i"),
  o: vowel("オー", "o", "ー", "o"),
  u: vowel("ユー", "i", "ュー", "u", true),
};

interface Rule {
  pattern: string;
  token: Token;
  /** 語頭のみ / 語尾のみ */
  at?: "start" | "end";
  /** 直後が母音なら適用しない */
  needsNoVowelAfter?: boolean;
}

/**
 * 綴り規則。長いパターンから順に試し、最初に一致したものを採用する。
 */
const RULES: Rule[] = [
  // --- 5 文字 ---
  { pattern: "ation", token: vowel("エイション", "e", "イション", "a") },
  { pattern: "otion", token: vowel("オーション", "o", "ーション", "o") },
  { pattern: "ction", token: lit("クション") },
  { pattern: "ought", token: vowel("オート", "o", "ート", "o") },
  // --- 4 文字 ---
  { pattern: "tion", token: combine("ション") },
  { pattern: "sion", token: combine("ジョン") },
  { pattern: "cial", token: combine("シャル") },
  { pattern: "tial", token: combine("シャル") },
  { pattern: "ight", token: vowel("アイト", "a", "イト", "i") },
  { pattern: "eigh", token: vowel("エイ", "e", "イ", "e") },
  { pattern: "ough", token: vowel("オー", "o", "ー", "o") },
  { pattern: "augh", token: vowel("オー", "o", "ー", "a") },
  { pattern: "ould", token: vowel("ウッド", "u", "ッド", "o") },
  { pattern: "tch", token: lit("ッチ") },
  { pattern: "dge", token: lit("ッジ") },
  { pattern: "ook", token: vowel("ック", "u", "ック", "o") },
  { pattern: "ood", token: vowel("ウッド", "u", "ッド", "o") },
  { pattern: "ool", token: vowel("ウール", "u", "ール", "o") },
  { pattern: "oon", token: vowel("ウーン", "u", "ーン", "o") },
  { pattern: "oom", token: vowel("ウーム", "u", "ーム", "o") },
  { pattern: "oot", token: vowel("ウート", "u", "ート", "o") },
  { pattern: "eep", token: vowel("イープ", "i", "ープ", "e") },
  { pattern: "eed", token: vowel("イード", "i", "ード", "e") },
  { pattern: "een", token: vowel("イーン", "i", "ーン", "e") },
  { pattern: "ead", token: vowel("エッド", "e", "ッド", "e") },
  // --- 3 文字 ---
  { pattern: "ump", token: vowel("アンプ", "a", "ンプ", "u") },
  { pattern: "ing", token: ING, at: "end" },
  { pattern: "igh", token: vowel("アイ", "a", "イ", "i") },
  { pattern: "alk", token: vowel("オーク", "o", "ーク", "a") },
  { pattern: "all", token: vowel("オール", "o", "ール", "a") },
  { pattern: "air", token: vowel("エア", "e", "ア", "a") },
  { pattern: "ear", token: vowel("イア", "i", "ア", "e") },
  // --- 2 文字 ---
  { pattern: "un", token: vowel("アン", "a", "ン", "u") },
  { pattern: "ee", token: vowel("イー", "i", "ー", "e") },
  { pattern: "ea", token: vowel("イー", "i", "ー", "e") },
  { pattern: "ei", token: vowel("エイ", "e", "イ", "e") },
  { pattern: "ey", token: vowel("エイ", "e", "イ", "e") },
  { pattern: "ie", token: vowel("イー", "i", "ー", "i") },
  { pattern: "oo", token: vowel("ウー", "u", "ー", "o") },
  { pattern: "ou", token: vowel("アウ", "a", "ウ", "o") },
  { pattern: "oa", token: vowel("オー", "o", "ー", "o") },
  { pattern: "ue", token: vowel("ユー", "u", "ー", "u") },
  { pattern: "ai", token: vowel("エイ", "e", "イ", "a") },
  { pattern: "ay", token: vowel("エイ", "e", "イ", "a") },
  { pattern: "oi", token: vowel("オイ", "o", "イ", "o") },
  { pattern: "oy", token: vowel("オイ", "o", "イ", "o") },
  { pattern: "au", token: vowel("オー", "o", "ー", "a") },
  { pattern: "aw", token: vowel("オー", "o", "ー", "a") },
  { pattern: "ew", token: vowel("ユー", "i", "ュー", "e", true) },
  { pattern: "ow", token: vowel("オウ", "o", "ウ", "o") },
  { pattern: "ar", token: vowel("アー", "a", "ー", "a") },
  { pattern: "er", token: vowel("アー", "a", "ー", "e") },
  { pattern: "ir", token: vowel("アー", "a", "ー", "i") },
  { pattern: "ur", token: vowel("アー", "a", "ー", "u") },
  { pattern: "or", token: vowel("オー", "o", "ー", "o") },
  { pattern: "ch", token: cons(ROW_CH, "チ") },
  { pattern: "sh", token: cons(ROW_SH, "シュ") },
  { pattern: "th", token: cons(ROW_TH, "ス") },
  { pattern: "ph", token: cons(ROW_PH, "フ") },
  { pattern: "wh", token: cons(ROW_WH, "ウ") },
  { pattern: "ck", token: lit("ック") },
  { pattern: "gh", token: lit("") },
  { pattern: "qu", token: lit("ク") },
  { pattern: "ll", token: lit("ル") },
  { pattern: "ss", token: lit("ス") },
  { pattern: "kn", token: cons(ROW_N, "ン"), at: "start" },
  { pattern: "wr", token: cons(ROW_R, "ル"), at: "start" },
  { pattern: "ng", token: lit("ング"), needsNoVowelAfter: true },
  { pattern: "mb", token: lit("ム"), at: "end" },
  // --- 1 文字(語尾の y を「イー」にする) ---
  { pattern: "y", token: vowel("イー", "i", "ー", "i"), at: "end" },
];

const VOWEL_CHARS = "aiueo";
const CONSONANT_CHARS = "bcdfghjklmnpqrstvwxyz";

function isVowel(ch: string | undefined): boolean {
  return ch !== undefined && ch.length === 1 && VOWEL_CHARS.includes(ch);
}

function isConsonant(ch: string | undefined): boolean {
  return ch !== undefined && ch.length === 1 && CONSONANT_CHARS.includes(ch);
}

/** 促音(ッ)にする重子音。n / l / r / h / w / y と ll / ss は対象外。 */
const SOKUON_DOUBLES = new Set(["p", "t", "k", "g", "d", "b", "f", "z", "m", "c"]);

// ---------------------------------------------------------------------------
// 変換本体
// ---------------------------------------------------------------------------

interface Prepared {
  /** 語尾処理・無音 e を落とした語幹 */
  letters: string;
  /** 長音として読む母音の位置 */
  longVowels: Set<number>;
  /** 語尾にそのまま付けるトークン */
  suffix: Token[];
}

/**
 * 語尾処理 + 無音 e の解決。
 * - -ed   → 「ド」(-t / -d の後は「エッド」)
 * - 子音+le → 「ル」
 * - 語尾の e は無音。直前の子音の前の母音を長音にする(-dge は規則側で処理)
 */
function prepareWord(word: string): Prepared {
  let letters = word;
  const suffix: Token[] = [];
  const longVowels = new Set<number>();

  if (letters.length > 3 && letters.endsWith("ed") && !/[aeiou]ed$/.test(letters)) {
    letters = letters.slice(0, -2);
    suffix.push(ED);
  } else if (
    letters.length > 3 &&
    letters.endsWith("le") &&
    isConsonant(letters[letters.length - 3])
  ) {
    letters = letters.slice(0, -2);
    suffix.push(lit("ル"));
  }

  // 無音 e: 「母音 + 子音 + e」で終わる場合、その母音を長音にする
  if (
    letters.length > 2 &&
    letters.endsWith("e") &&
    !letters.endsWith("dge") &&
    !isVowel(letters[letters.length - 2])
  ) {
    letters = letters.slice(0, -1);
    const vowelIndex = letters.length - 2;
    const vowelChar = letters[vowelIndex];
    if (isVowel(vowelChar) && !isVowel(letters[vowelIndex - 1])) {
      longVowels.add(vowelIndex);
    }
  }

  return { letters, longVowels, suffix };
}

/** 文字列をトークン列へ分解する。 */
function scanLetters(letters: string, longVowels: Set<number>): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < letters.length) {
    const rest = letters.slice(i);
    let matchedRule: Rule | undefined;
    for (const rule of RULES) {
      if (!rest.startsWith(rule.pattern)) continue;
      if (rule.at === "start" && i !== 0) continue;
      if (rule.at === "end" && i + rule.pattern.length !== letters.length) continue;
      if (rule.needsNoVowelAfter && isVowel(letters[i + rule.pattern.length])) continue;
      matchedRule = rule;
      break;
    }
    if (matchedRule) {
      tokens.push(matchedRule.token);
      i += matchedRule.pattern.length;
      continue;
    }

    const ch = letters[i];
    if (isVowel(ch)) {
      // 「un」などの規則に拾われなかった単母音
      tokens.push(longVowels.has(i) ? LONG_VOWELS[ch] : SHORT_VOWELS[ch]);
      i += 1;
      continue;
    }

    // 同じ子音の重なり → 促音
    if (i > 0 && ch === letters[i + 1] && SOKUON_DOUBLES.has(ch)) {
      tokens.push(SOKUON);
      i += 1;
      continue;
    }

    const single = SINGLE_CONS[ch];
    if (single) {
      tokens.push(single);
      i += 1;
      continue;
    }

    // 想定外の文字はそのまま通す
    tokens.push(lit(ch));
    i += 1;
  }
  return tokens;
}

/** トークン列をカタカナにする。 */
function combineTokens(tokens: Token[]): string {
  let out = "";
  let pending: ConsonantToken | null = null;
  const flush = (next?: ConsonantToken) => {
    if (pending) {
      // 「m」は次の子音の前で ン になる(simple → シンプル)。ただし y の前は ム。
      const useBefore = next && pending.beforeConsonant && next.row !== ROW_Y;
      out += useBefore ? pending.beforeConsonant! : pending.fallback;
      pending = null;
    }
  };
  for (const token of tokens) {
    switch (token.kind) {
      case "cons":
        flush(token);
        pending = token;
        break;
      case "vowel": {
        if (pending) {
          let row = pending.row;
          if (
            pending.hardRow &&
            (token.spelled === "a" || token.spelled === "o" || token.spelled === "u")
          ) {
            row = pending.hardRow;
          }
          if (token.yoon && pending.yoonRow) row = pending.yoonRow;
          out += row[VOWEL_INDEX[token.pair]] + token.extra;
          pending = null;
        } else {
          out += token.standalone;
        }
        break;
      }
      case "sokuon":
        flush();
        out += "ッ";
        break;
      case "combine":
        // 直前の子音は無音化する(action → アク + ション)
        pending = null;
        out += token.kana;
        break;
      case "ing":
        if (pending) {
          out += pending.row[VOWEL_INDEX.i] + "ング";
          pending = null;
        } else {
          out += "イング";
        }
        break;
      case "ed":
        if (pending) {
          out += pending.row[VOWEL_INDEX.e] + "ッド";
          pending = null;
        } else {
          out += "ド";
        }
        break;
      case "literal":
        flush();
        out += token.kana;
        break;
    }
  }
  flush();
  return out;
}

/** 1 単語(小文字・半角)をカタカナにする。 */
export function katakanaForWord(word: string): string {
  const prepared = prepareWord(word);
  const tokens = scanLetters(prepared.letters, prepared.longVowels);
  tokens.push(...prepared.suffix);
  return combineTokens(tokens);
}

/** 末尾が無声のかなかどうか(複数形の ス/ズ 判定)。 */
function endsVoiceless(kana: string): boolean {
  const unvoiced = "カキクケコサシスセソタチツテトハヒフヘホッ";
  for (let i = kana.length - 1; i >= 0; i -= 1) {
    const ch = kana[i];
    if (ch === "ー") continue;
    return unvoiced.includes(ch);
  }
  return false;
}

/** 辞書に単数形があれば複数形の読みを作る。 */
function pluralReading(word: string, dictionary: Record<string, string>): string | null {
  if (word.length < 4 || !word.endsWith("s")) return null;
  if (/(ss|us|is|as)$/.test(word)) return null;
  const candidates = word.endsWith("es")
    ? [word.slice(0, -2), word.slice(0, -1)]
    : [word.slice(0, -1)];
  for (const candidate of candidates) {
    const kana = dictionary[candidate];
    if (kana) return kana + (endsVoiceless(kana) ? "ス" : "ズ");
  }
  return null;
}

function convertWord(raw: string, dictionary: Record<string, string>): string {
  const word = raw.normalize("NFKC").toLowerCase();
  const direct = dictionary[word];
  if (direct) return direct;
  const plural = pluralReading(word, dictionary);
  if (plural) return plural;
  return katakanaForWord(word);
}

function mergeDictionary(extra: Record<string, string> | undefined): Record<string, string> {
  const merged: Record<string, string> = { ...DEFAULT_KATAKANA_DICTIONARY };
  if (!extra) return merged;
  for (const [key, value] of Object.entries(extra)) {
    merged[key.normalize("NFKC").toLowerCase()] = value;
  }
  return merged;
}

/**
 * 英文をカタカナ読みへ変換する。
 *
 * - 英字の連続を 1 単語として辞書 → 綴り規則の順で変換する
 * - 日本語・数字・記号・空白・改行はそのまま残す
 * - 全角英字は半角へ正規化してから変換する
 *
 * @example
 * englishToKatakana("Alice found a dragon!") // => "アリス ファウンド ア ドラゴン!"
 * englishToKatakana("Dragon", { dictionary: { dragon: "ドラゴーン" } }) // => "ドラゴーン"
 */
export function englishToKatakana(input: string, opts: KatakanaOptions = {}): string {
  if (typeof input !== "string" || input === "") return "";
  const dictionary = mergeDictionary(opts.dictionary);

  let out = "";
  let word = "";
  const flush = () => {
    if (word === "") return;
    out += convertWord(word, dictionary);
    word = "";
  };

  for (const ch of input) {
    if (LATIN.test(ch)) {
      word += ch;
    } else {
      flush();
      out += ch;
    }
  }
  flush();
  return out;
}
