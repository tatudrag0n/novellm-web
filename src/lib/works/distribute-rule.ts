/**
 * 本文のルールベース分割。
 *
 * 貼り付けた長文を「話」単位へ機械的に分割する。AI を使わないため、
 * オフラインでも失敗せず、AI 分割が使えない環境のフォールバックにもなる。
 *
 * 見出しとして採用するのは次の形だけ。本文中の短い行や注記行は拾わない(過分割の防止):
 *  - Markdown 見出し(`#`〜`######`)
 *  - `第N話` / `第N章` / `第N節` / `第N部` / `第N幕` / `第N編`
 *    (半角数字・全角数字・漢数字。行頭一致かつ 40 文字以下。`第2話の感想` のような続きは本文)
 *  - 行頭一致の `プロローグ` / `エピローグ` / `序章` / `終章` / `幕間` など(40 文字以下)
 *  - 記号見出し(`◆◇■□●○▲△▼▽★☆※` + 30 文字以下の語)。前後が空行のときだけ
 *    (`※★☆` は注記・強調に使われるため、「序章」「第1話」のような語が続くときだけ採用する)
 *  - 前後が空行の短い独立行(20 文字以下・文末記号なし・台詞/括弧/箇条書き記号で始まらない
 *    ・句点を含まない・数字だけ/記号だけではない・見出しらしい語)
 *
 * `前書き` / `後書き` / `あとがき` / `まえがき` / `注意書き` / `キャプション` などの注記行と、
 * 行頭が `（前書き）` `※` で始まる行は境界にしない(現在の話の本文に含める)。
 * 連続する見出しや本文が空の見出しは境界を作らず、前後のセクションへ連結する。
 *
 * 見出しが無い場合は空行区切り(mode: "blank")か、最大文字数での強制分割(mode: "chars")を使う。
 */

export type SplitMode = "heading" | "blank" | "chars";

export interface SplitOptions {
  /** 1話あたりの最大文字数(コードポイント数)。既定 6000 */
  maxCharsPerUnit?: number;
  /** 見出し検出を行うか(既定 true)。false の場合はすべて本文として扱う */
  detectHeadings?: boolean;
  /** 分割方式(既定 "heading") */
  mode?: SplitMode;
}

export interface SplitSegment {
  /** 見出し。見出しが無いブロックは空文字 */
  title: string;
  /** 本文(行区切りは改行のまま保持) */
  body: string;
}

const DEFAULT_MAX_CHARS = 6000;
/** 前後が空行の短い独立行を見出しとみなす最大文字数(全角・半角とも1文字で数える) */
const SHORT_HEADING_MAX_CHARS = 20;
/** 「第N話」など番号付き見出しの最大文字数 */
const NUMBERED_HEADING_MAX_CHARS = 40;
/** 「プロローグ」などキーワード見出しの最大文字数 */
const KEYWORD_HEADING_MAX_CHARS = 40;
/** 記号見出しの記号を除いた語の最大文字数 */
const SYMBOL_HEADING_MAX_CHARS = 30;

const HEADING_MARKDOWN = /^#{1,6}\s+\S/;
const HEADING_NUMBERED = /^第\s*[0-9０-９一二三四五六七八九十百千零〇]+\s*[話章節部幕編]/;
/** 「第N話」の直後に来たら本文とみなす文字(助詞・送り仮名・句読点) */
const NUMBERED_TAIL_REJECT = /[\u3041-\u3096。、，,.！？!?…‥]/;
const HEADING_KEYWORDS =
  /^(プロローグ|エピローグ|序章|終章|序幕|終幕|間章|幕間|閑話|番外編|外伝)(?:$|[\s\u3000:：・\-—―~〜「『（(【])/;
const HEADING_SYMBOLS = /^[◆◇■□●○▲△▼▽★☆※]/;
const SYMBOL_PREFIX = /^[◆◇■□●○▲△▼▽★☆※\s\u3000]+/;
/** `※★☆` は注記・強調(`※注` `★評価`)に使われるため、見出しらしい語が続くときだけ採用する */
const NOTE_SYMBOL = /^[※★☆]/;
/** 前書き・後書きなどの注記行。境界にしない */
const NOT_HEADING_LINE =
  /^(前書き|後書き|前書|後書|まえがき|あとがき|はじめに|おわりに|注|註|脚注|メモ|補足|出典|引用|キャプション|底本|初出)/;
/** 行末がこれらで終わる行は見出しにしない(文・台詞・閉じかっこの途中) */
const NOT_HEADING_TAIL = /[。、．，,.！!？?…‥」』）)】〉》〕"'’”]$/;
/** 行頭がこれらで始まる行は台詞・括弧・箇条書き記号とみなす */
const NOT_HEADING_HEAD = /^[「『（(【〔〈《"'‘“・\-–—*＊※]/;
const DIGITS_ONLY = /^[0-9０-９]+$/;
/** 文字・数字を含むか(記号だけの行を見出しにしないため) */
const HAS_WORD_CHAR = /[0-9０-９A-Za-zＡ-Ｚａ-ｚ\u3041-\u3096\u30a1-\u30fa\u4e00-\u9fff々〆]/;
/** 見出しらしい語(漢字だけ・カタカナだけ・「〜の章」の形) */
const TITLE_KANJI_ONLY = /^[\u4e00-\u9fff々〆〇]{1,12}$/;
const TITLE_KATAKANA_ONLY = /^[\u30a1-\u30fa\u30fc]{2,20}$/;
const TITLE_WITH_UNIT = /^[\u4e00-\u9fff\u30a1-\u30fa々〆〇]{1,19}[章話節部幕編]$/;

const SENTENCE_END = new Set(["。", "．", ".", "！", "!", "？", "?", "…", "\n"]);

/** 改行コードを \n に揃え、BOM を取り除く */
export function normalizeSplitText(text: string): string {
  return (text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function normalizeMaxChars(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) return DEFAULT_MAX_CHARS;
  return Math.floor(value);
}

function cleanTitle(value: string): string {
  return value
    .replace(/^[\s\u3000]+/, "")
    .replace(/[\s\u3000]+$/, "")
    .replace(/[::]\s*$/, "")
    .replace(/[\s\u3000]+$/, "")
    .trim();
}

/** 全角・半角とも1文字として数える(サロゲートペアも1文字) */
function charLength(value: string): number {
  return Array.from(value).length;
}

function isBlankLine(line: string | undefined): boolean {
  return line === undefined || line.trim() === "";
}

/** 短い語が見出しらしい形か(漢字だけ・カタカナだけ・「〜の章」) */
function isTitleLike(value: string): boolean {
  return TITLE_KANJI_ONLY.test(value) || TITLE_KATAKANA_ONLY.test(value) || TITLE_WITH_UNIT.test(value);
}

/** 話の区切りを表す語か(「序章」「第1話」など)。記号付きの注記行と区別する */
function isStructuralHeading(value: string): boolean {
  return HEADING_KEYWORDS.test(value) || HEADING_NUMBERED.test(value);
}

function numberedHeading(trimmed: string): string | null {
  const match = HEADING_NUMBERED.exec(trimmed);
  if (match === null) return null;
  if (charLength(trimmed) > NUMBERED_HEADING_MAX_CHARS) return null;
  // 「第2話の感想を書く」のように本文が続く行は見出しにしない
  const rest = trimmed.slice(match[0].length);
  if (rest !== "" && NUMBERED_TAIL_REJECT.test(rest.charAt(0))) return null;
  const title = cleanTitle(trimmed);
  return title === "" ? null : title;
}

function keywordHeading(trimmed: string): string | null {
  if (!HEADING_KEYWORDS.test(trimmed)) return null;
  if (charLength(trimmed) > KEYWORD_HEADING_MAX_CHARS) return null;
  const title = cleanTitle(trimmed);
  return title === "" ? null : title;
}

/** 記号見出し。前後が空行で、行全体が「記号 + 30文字以下の語」のときだけ採用する */
function symbolHeading(
  trimmed: string,
  previous: string | undefined,
  next: string | undefined,
): string | null {
  if (!isBlankLine(previous) || !isBlankLine(next)) return null;
  const rest = cleanTitle(trimmed.replace(SYMBOL_PREFIX, ""));
  if (rest === "") return null;
  if (charLength(rest) > SYMBOL_HEADING_MAX_CHARS) return null;
  if (NOT_HEADING_LINE.test(rest) || NOT_HEADING_TAIL.test(rest) || rest.includes("。")) return null;
  if (NOTE_SYMBOL.test(trimmed) && !isStructuralHeading(rest)) return null;
  return rest;
}

/** 前後が空行の短い独立行。本文の1行段落を拾わないよう条件を厳しくする */
function shortHeading(
  trimmed: string,
  previous: string | undefined,
  next: string | undefined,
): string | null {
  if (!isBlankLine(previous) || !isBlankLine(next)) return null;
  if (charLength(trimmed) > SHORT_HEADING_MAX_CHARS) return null;
  if (NOT_HEADING_TAIL.test(trimmed)) return null;
  if (NOT_HEADING_HEAD.test(trimmed)) return null;
  if (trimmed.includes("。")) return null;
  if (DIGITS_ONLY.test(trimmed)) return null;
  if (!HAS_WORD_CHAR.test(trimmed)) return null;
  if (!isTitleLike(trimmed)) return null;
  return cleanTitle(trimmed);
}

/**
 * i 行目が見出しならタイトル文字列を、違えば null を返す。
 * 前後行を参照するため行配列ごと受け取る。
 */
function headingAt(lines: string[], i: number): string | null {
  const raw = lines[i];
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  // 作者が明示した Markdown 見出しは注記行より優先する
  if (HEADING_MARKDOWN.test(trimmed)) {
    const title = cleanTitle(trimmed.replace(/^#{1,6}\s+/, ""));
    return title === "" ? null : title;
  }

  // 「（前書き）」「注意書き」などは境界にせず本文へ含める
  if (NOT_HEADING_LINE.test(trimmed)) return null;

  const numbered = numberedHeading(trimmed);
  if (numbered !== null) return numbered;

  // 行頭に空白(全角スペース含む)がある行は本文の字下げ・引用とみなす
  if (raw !== trimmed) return null;

  const keyword = keywordHeading(trimmed);
  if (keyword !== null) return keyword;

  if (HEADING_SYMBOLS.test(trimmed)) return symbolHeading(trimmed, lines[i - 1], lines[i + 1]);
  return shortHeading(trimmed, lines[i - 1], lines[i + 1]);
}

function splitByHeading(text: string, detectHeadings: boolean): SplitSegment[] {
  const lines = text.split("\n");
  const segments: SplitSegment[] = [];
  let heading: string | null = null;
  let buffer: string[] = [];
  let started = false;

  const flush = (): void => {
    if (!started) return;
    segments.push({ title: heading ?? "", body: buffer.join("\n") });
    buffer = [];
    heading = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const found = detectHeadings ? headingAt(lines, i) : null;
    if (found !== null) {
      flush();
      started = true;
      heading = found;
      continue;
    }
    started = true;
    buffer.push(lines[i]);
  }
  flush();
  return segments;
}

function joinTitles(left: string, right: string): string {
  return [left.trim(), right.trim()]
    .filter((part) => part !== "")
    .join(" ");
}

function appendHeadingLine(body: string, heading: string): string {
  if (heading === "") return body;
  const base = body.replace(/[\s\u3000]+$/, "");
  return base === "" ? heading : `${base}\n\n${heading}`;
}

/**
 * 空セクションを作らない。
 * 本文が空の見出しは、後ろに本文が続くなら次の見出しとして連結し(「第一章」+「第一話」)、
 * 後ろに本文が無いなら境界を作らず前のセクションへ戻す。
 */
function mergeEmptySections(segments: SplitSegment[]): SplitSegment[] {
  const result: SplitSegment[] = [];
  let index = 0;

  while (index < segments.length) {
    let heading = "";
    let cursor = index;
    while (cursor < segments.length && segments[cursor].body.trim() === "") {
      heading = joinTitles(heading, segments[cursor].title);
      cursor += 1;
    }

    if (cursor >= segments.length) {
      if (heading === "") return result;
      const previous = result[result.length - 1];
      if (previous === undefined) {
        result.push({ title: heading, body: "" });
      } else {
        result[result.length - 1] = { title: previous.title, body: appendHeadingLine(previous.body, heading) };
      }
      return result;
    }

    result.push({ title: joinTitles(heading, segments[cursor].title), body: segments[cursor].body });
    index = cursor + 1;
  }

  return result;
}

function splitByBlank(text: string): SplitSegment[] {
  return text
    .split(/\n{2,}/)
    .map((group) => ({ title: "", body: group }))
    .filter((segment) => segment.body.trim() !== "");
}

/** 文末優先で maxChars 以内に切る。見つからなければ文字数で切る */
function cutIndex(chars: string[], limit: number): number {
  const lower = Math.max(1, Math.floor(limit / 2));
  for (let i = limit; i > lower; i--) {
    if (SENTENCE_END.has(chars[i - 1])) return i;
  }
  return limit;
}

function trimLeadingBlank(chars: string[]): string[] {
  let start = 0;
  while (start < chars.length && (chars[start] === "\n" || chars[start] === "\u3000" || chars[start] === " ")) {
    start++;
  }
  return start === 0 ? chars : chars.slice(start);
}

function splitByLength(segment: SplitSegment, maxChars: number): SplitSegment[] {
  let chars = Array.from(segment.body);
  if (chars.length <= maxChars) return [segment];

  const parts: SplitSegment[] = [];
  let index = 1;
  while (chars.length > maxChars) {
    const cut = cutIndex(chars, maxChars);
    const head = chars.slice(0, cut).join("");
    if (head.trim() !== "") {
      parts.push({
        title: segment.title === "" ? "" : index === 1 ? segment.title : `${segment.title}(続き${index})`,
        body: head,
      });
    }
    chars = trimLeadingBlank(chars.slice(cut));
    index++;
  }
  if (chars.length > 0) {
    parts.push({
      title: segment.title === "" ? "" : index === 1 ? segment.title : `${segment.title}(続き${index})`,
      body: chars.join(""),
    });
  }
  return parts.length === 0 ? [] : parts;
}

/**
 * 本文を話単位に分割する。
 * 空文字・空白のみの入力では空配列を返し、見出しだけの入力では本文が空の要素を返す。
 * ただし本文が空になる境界は作らず、連続する見出しは1つの見出しにまとめる。
 */
export function splitText(text: string, opts: SplitOptions = {}): SplitSegment[] {
  const mode = opts.mode ?? "heading";
  const maxChars = normalizeMaxChars(opts.maxCharsPerUnit);
  const detectHeadings = opts.detectHeadings ?? true;

  const normalized = normalizeSplitText(text);
  if (normalized.trim() === "") return [];

  let base: SplitSegment[];
  if (mode === "blank") base = splitByBlank(normalized);
  else if (mode === "chars") base = [{ title: "", body: normalized }];
  else base = mergeEmptySections(splitByHeading(normalized, detectHeadings));

  const result: SplitSegment[] = [];
  for (const segment of base) {
    for (const part of splitByLength(segment, maxChars)) {
      const title = cleanTitle(part.title);
      const body = part.body.replace(/^\n+/, "").replace(/\s+$/, "");
      if (title === "" && body.trim() === "") continue;
      result.push({ title, body });
    }
  }
  return result;
}
