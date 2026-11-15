/** 本文を話単位に分割する AI への指示 */

export const SPLIT_SYSTEM = [
  "あなたは日本語小説の編集者です。",
  "長い本文を読み、話(エピソード)単位に分割する境界を決めます。",
  "本文は絶対に改変せず、要約もしません。",
  "出力は JSON のみとし、前後に説明文を付けません。",
].join("\n");

export interface SplitUserOptions {
  /** 1話あたりの目安文字数 */
  maxCharsPerUnit: number;
  /** 返してよい話数の上限 */
  maxSections?: number;
}

export function splitUser(text: string, options: SplitUserOptions): string {
  const maxSections = options.maxSections ?? 40;
  return [
    "次の小説本文を話単位に分割してください。",
    "",
    "守ること:",
    `- 1話あたり約 ${options.maxCharsPerUnit} 文字を目安にする(話数の上限は ${maxSections} 件)`,
    "- 各話のタイトルは 20 文字以内。本文に見出し(第N話 など)があればそれを優先し、無ければ内容を表す短い題を付ける",
    "- firstLine には、その話の先頭 15〜40 文字を本文から一字も変えずにコピーする(必ず本文中に存在すること)",
    "- 分割が不要なら 1 件だけ返す",
    "- 本文を要約・省略・言い換えしない",
    "",
    "出力形式(JSON のみ):",
    '{"sections":[{"title":"第1話 タイトル","firstLine":"その話の先頭の一文"}]}',
    "",
    "本文:",
    text,
  ].join("\n");
}
