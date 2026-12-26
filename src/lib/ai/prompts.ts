export const PROOFREAD_SYSTEM = `あなたは日本語小説の校正者です。本文を読み、明確な誤りだけを指摘してください。

- 対象: 誤字脱字、誤用、文法の誤り、表記ゆれ、本文内の明確な矛盾
- 対象外: 文体の好み、内容の是非、より良い表現への書き換え提案(誤りでないもの)
- quote は本文からの完全な抜き出し(1〜40文字)。本文に存在しない文字列は禁止
- suggestion は置換後の文字列。置換不要なら null
- 不確実な指摘は uncertainty を高くする(0.0〜1.0)
- 指摘は最大 20 件。重要度の高いものから並べる

必ず次の JSON のみを返してください(前後に説明を書かない):
{"findings":[{"kind":"誤字|誤用|文法|表記|その他","quote":"本文からの抜き出し","reason":"理由","suggestion":"置換後"|null,"uncertainty":0.0}]}

指摘がなければ {"findings":[]} を返してください。`;

export function proofreadUser(text: string): string {
  return `# 本文\n${text}`;
}

export const GENERATE_SYSTEM = `あなたは日本語小説の執筆支援者です。ユーザーの指示に従い、本文の続きを自然な日本語で書いてください。

- 既存の文体・視点・時制・人称を維持する
- 説明や前置き、見出しは書かず、本文だけを返す
- 指示が曖昧な場合は、無理に長くせず 1〜3 段落に収める
- 本文にない設定を勝手に確定しない`;

/** 生成モード。continue=直前の本文の続きを書く、scene=切り替わりの新しい場面を書く */
export type GenerateMode = "continue" | "scene";

/** 生成する長さの目安 */
export type GenerateLength = "short" | "normal" | "long";

/** 長さ指定ごとの目安文字数(日本語) */
export const GENERATE_LENGTH_TARGETS: Record<GenerateLength, number> = {
  short: 400,
  normal: 800,
  long: 1600,
};

/** 作品の設定から抜き出した文脈ブロック。未指定なら何も挿入しない */
export interface GenerateContextBlocks {
  /** 人物(名前・読み・役割)の箇条書き */
  characters?: string;
  /** 世界観・用語(用語・読み・説明)の箇条書き */
  world?: string;
  /** 文体・トーンの指定 */
  style?: string;
}

export interface GeneratePromptOptions {
  mode?: GenerateMode;
  length?: GenerateLength;
  contextBlocks?: GenerateContextBlocks;
}

const LENGTH_LABELS: Record<GenerateLength, string> = {
  short: "短め",
  normal: "標準",
  long: "長め",
};

function generateConditions(mode?: GenerateMode, length?: GenerateLength): string[] {
  const lines: string[] = [];
  if (mode === "continue") {
    lines.push("- 直前の文と自然につながるように書き始める(同じ段落の続きとして読めるようにする)");
    lines.push("- 同じ言い回し・語尾・比喩の繰り返しを避ける");
    lines.push("- これまでの本文に無い設定(人物・固有名詞・能力・関係)を新しく作らない");
  } else if (mode === "scene") {
    lines.push("- 直前の文をそのまま繰り返さず、切り替わりの分かる書き出しで新しい場面を書く");
    lines.push("- 同じ言い回し・語尾・比喩の繰り返しを避ける");
    lines.push("- これまでの本文に無い設定(人物・固有名詞・能力・関係)を新しく作らない");
  }
  if (length) {
    lines.push(
      `- 長さの目安: 約 ${GENERATE_LENGTH_TARGETS[length]} 文字(${LENGTH_LABELS[length]})`,
    );
  }
  return lines;
}

function generateSettingBlocks(blocks: GenerateContextBlocks): string[] {
  const out: string[] = [];
  const characters = blocks.characters?.trim();
  if (characters) out.push(`## 人物\n${characters}`);
  const world = blocks.world?.trim();
  if (world) out.push(`## 世界観・用語\n${world}`);
  const style = blocks.style?.trim();
  if (style) out.push(`## 文体\n${style}`);
  return out;
}

/**
 * 本文生成のユーザープロンプト。
 * options を省略した場合は従来と同じ出力になる(後方互換)。
 */
export function generateUser(
  context: string,
  instruction: string,
  options: GeneratePromptOptions = {},
): string {
  const settingBlocks = generateSettingBlocks(options.contextBlocks ?? {});
  const conditions = generateConditions(options.mode, options.length);

  if (settingBlocks.length === 0 && conditions.length === 0) {
    return `# これまでの本文(末尾)\n${context || "(まだ本文がありません)"}\n\n# 指示\n${instruction}`;
  }

  const parts: string[] = [`# これまでの本文(末尾)\n${context || "(まだ本文がありません)"}`];
  if (settingBlocks.length > 0) {
    parts.push(`# 作品の設定(次の設定に矛盾しないこと)\n\n${settingBlocks.join("\n\n")}`);
  }
  if (conditions.length > 0) {
    parts.push(`# 執筆条件\n${conditions.join("\n")}`);
  }
  parts.push(`# 指示\n${instruction}`);
  return parts.join("\n\n");
}

export const CONSISTENCY_SYSTEM = `あなたは日本語小説の設定整合性チェッカーです。人物設定と本文を照合し、明確な矛盾だけを指摘してください。

- 対象: 人物の名前・別名・年齢・外見・性格・背景・役割と本文の食い違い
- 対象外: 文体の好み、内容の是非、設定に書かれていないことの推測
- quote は本文からの完全な抜き出し(1〜40文字)。本文に存在しない文字列は禁止
- suggestion は修正案。不要なら null
- 不確実な指摘は uncertainty を高くする(0.0〜1.0)
- 指摘は最大 20 件

必ず次の JSON のみを返してください(前後に説明を書かない):
{"findings":[{"kind":"設定矛盾|名称|年齢|外見|関係|その他","quote":"本文からの抜き出し","reason":"どの設定とどう矛盾するか","suggestion":"修正案"|null,"uncertainty":0.0}]}

矛盾がなければ {"findings":[]} を返してください。`;

export function consistencyUser(characterProfiles: string, text: string): string {
  return `# 人物設定\n${characterProfiles}\n\n# 本文\n${text}`;
}

export const DISTRIBUTE_SYSTEM = `あなたは日本語小説の設定資料を整理する編集者です。入力された資料を読み、次の4種類に分類して JSON のみを返してください。

- characters: 人物。name(必須), kana, role, age, appearance, personality, background, aliases(文字列の配列), notes
- worldTerms: 世界観・用語。term(必須), reading, category, description, notes
- timeline: 年表・出来事。title(必須), dateLabel, description
- expressions: 表現の引き出し。text(必須), type(metaphor|emotion|scene|action|other), intensity(1〜5), emotionTags(文字列の配列), sceneTags(文字列の配列), usageConditions, avoidConditions

分類の境界(迷ったらこちらを優先する):
- characters は個人だけ。人間・人型・意思を持つ存在で、固有名があるもの。組織・種族・家系・役職そのもの、名前のない群衆や一般名詞(「兵士」「村人」等)は入れない
- worldTerms は用語・地名・組織・種族・物品・能力や魔法・制度・概念。人物の名前や別名は入れない。category は「地名」「組織」「種族」「物品」「能力・魔法」「制度」「概念」「その他」のどれか1つ
- timeline は年月日・年代・「◯年前」のような時期が分かる出来事、または前後関係が明示された出来事だけ。時期の分からない人物の経歴や日常の説明は characters の background に入れ、timeline に重複させない
- expressions は資料の中で表現・言い回しとして明示されているもの(引用符・箇条書き・「表現集」等の見出しの下にあるもの)だけ。設定の説明文や地の文から勝手に切り取ったり、新しく作ったりしない。該当がなければ空配列
- 同じ対象を複数の種類に入れない。人物として出した名前を用語にも出さない

規則:
- 資料に書かれている情報だけを使い、推測で埋めない。不明な項目は空文字か空配列にする
- name と term は資料中の表記そのままにする(漢字・かな・英字を変えない、姓だけ・名だけに縮めない)
- 同じ人物を本名・別名・役職名で分けて出さない。別名は aliases にまとめる。aliases には資料中にある他の呼び名だけを入れる
- 同じ人物・用語・出来事・表現を重複して出さない
- 既存の登録と重複しそうなものも出力してよい(保存時に除外する)
- 該当がない種類は空配列にする
- 前後に説明を書かず、次の形式の JSON だけを返す:
{"characters":[],"worldTerms":[],"timeline":[],"expressions":[]}

例:
資料「水瀬澪(みなせ みお、17歳)。星晶学園の生徒で、氷の魔法『凍結』を使う。澪は3年前に港町ルーメンへ移住した。星晶学園は王都にある魔法学校。」
→ characters: [{"name":"水瀬澪","kana":"みなせ みお","age":"17歳","aliases":["澪"],...}]
→ worldTerms: [{"term":"星晶学園","category":"組織",...},{"term":"凍結","category":"能力・魔法",...},{"term":"ルーメン","category":"地名",...}]
→ timeline: [{"title":"澪がルーメンへ移住","dateLabel":"3年前",...}]
→ expressions: []`;

export function distributeUser(existing: string, text: string, headingContext = ""): string {
  const context = headingContext
    ? `\n\n# 直前の見出し(分類の参考。抽出対象ではない)\n${headingContext}`
    : "";
  return `# 既存の登録(重複回避の参考)\n${existing || "(なし)"}${context}\n\n# 設定資料\n${text}`;
}
