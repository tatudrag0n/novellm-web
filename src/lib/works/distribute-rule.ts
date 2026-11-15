/**
 * 本文のルールベース分割。
 *
 * 貼り付けた長文を「話」単位へ機械的に分割する。AI を使わないため、
 * オフラインでも失敗せず、AI 分割が使えない環境のフォールバックにもなる。
 *
 * 検出する見出し:
 *  - `第N話` / `第N章` / `第N節` / `第N部` / `第N幕` / `第N編`(漢数字・全角数字も可)
 *  - Markdown 見出し(`#`〜`######`)
 *  - 行頭の記号(`◆◇■□●○▲△▼▽★☆※`)
 *  - 前後が空行の短い独立行(会話文・文末に句読点がある行は除く)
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
/** 短い独立行を見出しとみなす最大長 */
const SHORT_HEADING_MAX_CHARS = 30;

const HEADING_NUMBERED = /^第\s*[0-9０-９一二三四五六七八九十百千零〇]+\s*[話章節部幕編]/;
const HEADING_MARKDOWN = /^#{1,6}\s+\S/;
const HEADING_SYMBOLS = /^[◆◇■□●○▲△▼▽★☆※]/;
/** 「序章」「プロローグ」など、話の区切りを表す独立行 */
const HEADING_KEYWORDS =
  /^(序章|終章|序幕|終幕|プロローグ|エピローグ|幕間|閑話|番外編|あとがき|後書き|前書き|はじめに|おわりに)([\s\u3000].*)?$/;
/** 「〜の章」「〜の話」のように話の区切りで終わる行 */
const HEADING_SUFFIX = /^.{1,20}[章話節部幕編]$/;
/** 漢字だけの短い独立行(「序章」「帰還」など) */
const HEADING_KANJI_ONLY = /^[\u4e00-\u9fff\u3005\u3006]{1,10}$/;
const SENTENCE_END = new Set(["。", "．", ".", "！", "!", "？", "?", "…", "\n"]);
const SENTENCE_END_TAIL = /[。．.！!？?、,]$/;
const DIALOGUE_CHARS = /[「」『』（）()]/;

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

function isBlankLine(line: string | undefined): boolean {
  return line === undefined || line.trim() === "";
}

/**
 * i 行目が見出しならタイトル文字列を、違えば null を返す。
 * 前後行を参照するため行配列ごと受け取る。
 */
function headingAt(lines: string[], i: number): string | null {
  const raw = lines[i];
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  // 段落の途中に現れる長い行は見出しとみなさない(前が空行でない場合は長さで制限)
  if (!isBlankLine(lines[i - 1]) && trimmed.length > 60) return null;

  if (HEADING_MARKDOWN.test(trimmed)) {
    const title = cleanTitle(trimmed.replace(/^#{1,6}\s+/, ""));
    return title === "" ? null : title;
  }

  if (HEADING_NUMBERED.test(trimmed)) {
    const title = cleanTitle(trimmed);
    return title === "" ? null : title;
  }

  if (HEADING_SYMBOLS.test(trimmed)) {
    const rest = cleanTitle(trimmed.replace(/^[◆◇■□●○▲△▼▽★☆※\s]+/, ""));
    return rest === "" ? cleanTitle(trimmed) : rest;
  }

  // 行頭に空白(全角スペース含む)がある行は本文の字下げとみなす
  if (raw !== trimmed) return null;
  if (trimmed.length > SHORT_HEADING_MAX_CHARS) return null;
  if (SENTENCE_END_TAIL.test(trimmed)) return null;
  if (DIALOGUE_CHARS.test(trimmed)) return null;
  // 前後が空行であること(先頭・末尾は空行とみなす)
  if (!isBlankLine(lines[i - 1]) || !isBlankLine(lines[i + 1])) return null;
  // 短い独立行のうち見出しらしい形だけを採用する(本文の1行段落を拾わないため)
  if (HEADING_KEYWORDS.test(trimmed) || HEADING_SUFFIX.test(trimmed) || HEADING_KANJI_ONLY.test(trimmed)) {
    return cleanTitle(trimmed);
  }
  return null;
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
  else base = splitByHeading(normalized, detectHeadings);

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
