/**
 * 決定的な本文整形(ローカル整形)。
 *
 * 設計方針:
 * - AI を使わない純関数。同じ入力には常に同じ出力を返す。
 * - 「空行を整える」「字下げして」のような定型的な指示は、AI に投げずに即座に処理する。
 * - AI 任せにできない曖昧な指示だけを `detectLocalFormat` が null で返し、呼び出し側が AI へ回す。
 *
 * 安定させている点:
 * - 改行コードは入力の CRLF / CR を LF に正規化する(出力は常に LF)。
 * - 末尾の改行は「入力が改行で終わっていた場合だけ」1 つ残す。増減させない。
 * - 全角スペース(U+3000)も空白として扱う。
 *
 * 各ルールの挙動:
 * - `blank-lines`       … 連続する空行を 1 行にまとめ、文頭・文末の余分な空行を削除する
 * - `trim-spaces`       … 各行末の半角スペース・タブ・全角スペースを削除する(行頭は触らない)
 * - `indent`            … 空行以外の各行頭に全角スペースを 1 つ付ける(既に付いていれば何もしない)
 * - `unindent`          … 各行頭の全角/半角スペース・タブをすべて削除する
 * - `remove-blank-lines`… 空行をすべて削除する
 * - `join-lines`        … 段落内の折り返し改行だけを結合する。句点の後ろと会話文の頭の改行は残す
 */

export type LocalFormatRule =
  | "blank-lines"
  | "trim-spaces"
  | "indent"
  | "unindent"
  | "remove-blank-lines"
  | "join-lines";

/** 全ルールの一覧(UI の選択肢などで使う)。 */
export const LOCAL_FORMAT_RULES: readonly LocalFormatRule[] = [
  "blank-lines",
  "trim-spaces",
  "indent",
  "unindent",
  "remove-blank-lines",
  "join-lines",
];

/**
 * UI のプレースホルダに使える指示の例。
 * いずれも `detectLocalFormat` が対応するルールを返す。
 */
export const LOCAL_FORMAT_EXAMPLES: readonly string[] = [
  "空行を整えて",
  "空白行を詰めて",
  "段落の間を1行に",
  "空行を全部消して",
  "字下げして",
  "行頭を下げて",
  "字下げを外して",
  "行末の空白を消して",
  "段落内の改行を結合して",
];

/** 全角スペース。 */
const IDEOGRAPHIC_SPACE = "\u3000";

/** 行末から落とす空白(半角スペース・タブ・全角スペース・NBSP)。 */
const TRAILING_SPACE = /[ \t\u3000\u00a0]+$/;

/** 行頭から落とす空白(半角スペース・タブ・全角スペース・NBSP)。 */
const LEADING_SPACE = /^[ \t\u3000\u00a0]+/;

/** これで終わる行の後ろは、段落の切れ目とみなして改行を残す。 */
const SENTENCE_END = /[。．.！!？?…‥」』）)\]】》〉]$/;

/** これで始まる行は、新しいブロックの頭とみなして改行を残す。 */
const BLOCK_START =
  /^(?:[「『（(【《〈#>*・─—―※]|[-+][ \t\u3000]|\d+[.．)）][ \t\u3000]?)/;

/** 英字同士をつなぐときにだけ半角スペースを 1 つ入れる。 */
const LATIN_END = /[A-Za-z0-9,.;:'")\]!?]$/;
const LATIN_START = /^[A-Za-z0-9"'([/]/;

/** 空行(全角スペースだけの行も空行とみなす)。 */
export function isBlankLine(line: string): boolean {
  return line.trim() === "";
}

/** 改行コードを LF に揃える。 */
export function normalizeNewlines(text: string): string {
  return (text ?? "").replace(/\r\n?/g, "\n");
}

/** 行頭の全角スペースを 1 つ付ける(既に付いていればそのまま)。 */
function indentLine(line: string): string {
  return line.startsWith(IDEOGRAPHIC_SPACE) ? line : IDEOGRAPHIC_SPACE + line;
}

/**
 * 段落内の折り返し改行を結合する。
 * 空行(段落の切れ目)と、句点の後ろ・会話文の頭の改行は残す。
 */
function joinLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (isBlankLine(line)) {
      out.push("");
      continue;
    }
    const lastIndex = out.length - 1;
    const prev = lastIndex >= 0 ? out[lastIndex] : "";
    const joinable =
      prev !== "" &&
      !isBlankLine(prev) &&
      !SENTENCE_END.test(prev) &&
      !BLOCK_START.test(line);
    if (!joinable) {
      out.push(line);
      continue;
    }
    const left = prev.trimEnd();
    const right = line.trim();
    const separator = LATIN_END.test(left) && LATIN_START.test(right) ? " " : "";
    out[lastIndex] = left + separator + right;
  }
  return out;
}

/** 各ルールの本体(行配列 → 行配列)。 */
function applyRule(lines: string[], rule: LocalFormatRule): string[] {
  switch (rule) {
    case "blank-lines": {
      const collapsed: string[] = [];
      for (const line of lines) {
        if (isBlankLine(line)) {
          // 文頭の空行と、連続する空行の 2 行目以降は捨てる
          if (collapsed.length === 0 || collapsed[collapsed.length - 1] === "") continue;
          collapsed.push("");
          continue;
        }
        collapsed.push(line);
      }
      // 文末の空行を落とす
      while (collapsed.length > 0 && collapsed[collapsed.length - 1] === "") collapsed.pop();
      return collapsed;
    }
    case "trim-spaces":
      return lines.map((line) => line.replace(TRAILING_SPACE, ""));
    case "indent":
      return lines.map((line) => (isBlankLine(line) ? line : indentLine(line)));
    case "unindent":
      return lines.map((line) => (isBlankLine(line) ? line : line.replace(LEADING_SPACE, "")));
    case "remove-blank-lines":
      return lines.filter((line) => !isBlankLine(line));
    case "join-lines":
      return joinLines(lines);
    default:
      return lines;
  }
}

/**
 * 本文にローカル整形を適用する。
 *
 * - 改行コードは LF に正規化する。
 * - 末尾の改行は、入力が改行で終わっていた場合だけ 1 つ残す。
 * - 整形しても内容が変わらない場合は、入力とまったく同じ文字列を返す
 *   (改行コードだけが違う場合も、比較用に LF 正規化した文字列を返す)。
 */
export function applyLocalFormat(text: string, rule: LocalFormatRule): string {
  const normalized = normalizeNewlines(text);
  const hadTrailingNewline = normalized.endsWith("\n");
  const lines = normalized.split("\n");
  if (hadTrailingNewline) lines.pop();

  const formatted = applyRule(lines, rule);
  const body = formatted.join("\n");
  // 整形の結果なにも残らなければ空文字(末尾改行だけを残さない)
  if (body === "") return "";
  return hadTrailingNewline ? `${body}\n` : body;
}

interface NormalizedInstruction {
  /** 空白をすべて取り除いた文字列(日本語の表記ゆれ対策)。 */
  compact: string;
  /** 空白を 1 つに畳んだ文字列(英語の語句対策)。 */
  spaced: string;
}

function normalizeInstruction(instruction: string): NormalizedInstruction {
  const base = (instruction ?? "").normalize("NFKC").toLowerCase();
  return {
    compact: base.replace(/[\s\u3000]+/g, ""),
    spaced: base.replace(/[\s\u3000]+/g, " ").trim(),
  };
}

/**
 * 指示文からローカル整形のルールを推定する。
 *
 * 対応する表現の例(表記ゆれ・ひらがな・全角/半角・英語混在に対応):
 * - `blank-lines`        「空行を整えて」「空白行を詰めて」「段落の間を1行に」「余分な空行を詰める」
 *                        「くうぎょうをととのえて」「collapse blank lines」
 * - `remove-blank-lines` 「空行を全部消して」「空行をすべて削除」「空行をなくして」
 *                        「remove blank lines」
 * - `trim-spaces`        「行末の空白を消して」「行末のスペースを削除」「末尾の空白を取り除く」
 *                        「余分な空白を詰めて」「trim trailing spaces」
 * - `indent`             「字下げして」「行頭を下げて」「行頭に全角スペースを入れる」
 *                        「インデントして」「indent」
 * - `unindent`           「字下げを外して」「行頭を上げて」「インデントを解除」「行頭を揃えて」
 *                        「unindent」「dedent」
 * - `join-lines`         「段落内の不要な改行を結合」「改行をつなげて」「折り返しを直して」
 *                        「join lines」
 *
 * 該当しなければ null を返す(呼び出し側は AI に回す)。
 */
export function detectLocalFormat(instruction: string): LocalFormatRule | null {
  const { compact, spaced } = normalizeInstruction(instruction);
  if (compact === "") return null;

  // --- 概念の検出 -----------------------------------------------------------
  const lineHead =
    /(行頭|行の先頭|行のはじめ|行の頭|ぎょうとう|字下げ|字上げ|じさげ|じあげ|インデント|いんでんと|indent)/.test(
      compact,
    ) || /indent/.test(spaced);

  const lineEnd =
    /(行末|行のおわり|行の終わり|ぎょうまつ|行の後ろ|行のうしろ|末尾|まつび)/.test(compact) ||
    /(trailing|line\s*end|at\s*the\s*end\s*of\s*(the\s*)?lines?)/.test(spaced);

  const blankLine =
    /(空行|空白行|空白の行|空の行|あき行|くうぎょう|くうはくぎょう|くうはくのぎょう)/.test(compact) ||
    /(blank|empty)\s*lines?/.test(spaced);

  const paragraphGap =
    /(段落|だんらく|パラグラフ)[^、。]{0,8}(間|あいだ)[^、。]{0,10}(1行|一行|いちぎょう|あけ|空け|空行|詰め|つめ|詰ま|つま)/.test(
      compact,
    );

  const newline =
    /(改行|かいぎょう|折り返し|おりかえし)/.test(compact) ||
    /(line\s*break|soft\s*wrap|wrap)/.test(spaced);

  const wantsRemove =
    /(全部|すべて|全て|いっさい|一切|残らず|残さず|一掃|まるごと|無し|なし|なくして|無くして|なくす|無くす|消して|消す|けして|けす|削除|除去|取り除|とりのぞ|除いて|とって|とる)/.test(
      compact,
    ) || /(remove|delete|drop|strip|clear|no\s+blank)/.test(spaced);

  // 「空行を入れて」のような追加の指示はローカル整形では扱わない(AI に回す)。
  const wantsInsert =
    /(入れて|入れたい|入れる|挿入|追加|あけて|空けて|空ける|増や|ふや)/.test(compact) ||
    /(insert|add)/.test(spaced);

  const wantsNormalize =
    /(整え|整頓|ととの|なお|直し|直して|詰め|つめ|1行|一行|ひとつ|一つ|そろえ|揃え|まとめ|統一|詰ま|つま)/.test(
      compact,
    ) || /(collapse|normalize|tidy|squeeze|merge|reduce)/.test(spaced);

  const wantsJoin =
    /(結合|つな|繋|まとめ|なお|直し|直して|削除|除去|取り除|取っ|とっ|除い|なくし|無くし|解除|off)/.test(
      compact,
    ) || /(join|merge|unwrap|remove)/.test(spaced);

  const wantsUnindent =
    /(外して|外す|はずして|はずす|解除|かいじょ|取って|とって|取り除|削除|消して|なくして|無くして|なし|無し|そろえ|揃え|整え|上げて|あげて)/.test(
      compact,
    ) || /(unindent|dedent|remove|strip|outdent)/.test(spaced);

  const trimWord =
    /(空白|スペース|余白|くうはく|すぺーす|whitespace)/.test(compact) ||
    /(space|whitespace)/.test(spaced);
  const trimVerb =
    /(詰め|つめ|消|けし|けす|削除|除去|取|とっ|除|なお|直|整え|ととの|そろえ|揃え)/.test(compact) ||
    /(trim|remove|delete|strip|clean)/.test(spaced);

  // --- 優先順位つきの判定(より具体的な指示を先に取る) ----------------------
  // 1. 字下げ(インデント)系。「行頭を揃えて」は字下げの解除とみなす。
  if (lineHead) return wantsUnindent ? "unindent" : "indent";

  // 2. 行末の空白。「行末の空白を消して」は空行の指示より優先する。
  if (lineEnd && trimWord) return "trim-spaces";

  // 3. 「段落の間を1行に」系。
  if (paragraphGap) return "blank-lines";

  // 4. 空行系。「全部消して」は削除、それ以外は詰め直し。
  if (blankLine) {
    if (wantsInsert && !wantsNormalize && !wantsRemove) return null;
    if (wantsRemove && !wantsNormalize) return "remove-blank-lines";
    return "blank-lines";
  }

  // 5. 改行の結合。「改行を入れて」のような追加指示には反応しない。
  if (newline && wantsJoin) return "join-lines";

  // 6. 空白の整理(空行以外)。
  if (trimWord && trimVerb) return "trim-spaces";

  // 7. 英語のみの言い回しの取りこぼしを拾う。
  if (/join\s+(the\s+)?lines?/.test(spaced)) return "join-lines";
  if (/(collapse|tidy|normalize)\s+(up\s+)?(blank|empty)/.test(spaced)) return "blank-lines";
  if (/(remove|delete|drop)\s+(all\s+)?(blank|empty)/.test(spaced)) return "remove-blank-lines";
  if (/(trim|remove)\s+(trailing\s+)?(spaces?|whitespace)/.test(spaced)) return "trim-spaces";

  return null;
}
