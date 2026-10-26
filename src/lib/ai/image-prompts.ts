import type { CharacterRow } from "@/lib/characters/types";
import type { WorldTermRow } from "@/lib/world/types";
import type { WorkRow } from "@/lib/works/types";

export const IMAGE_PROMPT_SYSTEM = `あなたは日本語小説の表紙・人物イラストの発注書を作るアートディレクターです。
与えられた作品情報から、画像生成 AI に渡す英語のプロンプトを 1 つ作ってください。

- 出力は英語のプロンプトのみ。説明・見出し・引用符・コードブロックは不要
- 日本のライトノベル表紙として自然な構図・照明・色彩にする
- 文字・ロゴ・透かし・署名は入れない
- 人物の外見は設定に書かれた範囲で具体化し、書かれていない設定を断定しない
- 1 段落、200 語以内`;

function characterLine(c: CharacterRow): string {
  const parts = [
    c.name,
    c.kana ? `(${c.kana})` : "",
    c.role,
    c.age,
    c.appearance,
    c.personality,
  ].filter((p) => p !== "");
  return `- ${parts.join(" / ")}`;
}

export function coverPromptUser(
  work: WorkRow,
  characters: CharacterRow[],
  terms: WorldTermRow[],
): string {
  const cast = characters
    .filter((c) => c.isActive)
    .slice(0, 8)
    .map(characterLine)
    .join("\n");
  const world = terms
    .slice(0, 10)
    .map((t) => `- ${t.term}${t.description ? `: ${t.description}` : ""}`)
    .join("\n");
  return `# 作品
タイトル: ${work.title}
作者: ${work.author || "(未設定)"}

# 主要人物
${cast || "(未設定)"}

# 世界観
${world || "(未設定)"}

# 依頼
この作品の表紙絵。縦長(本の表紙)構図。主人公を中心に、作品の雰囲気が伝わる一枚。`;
}

export function characterPromptUser(workTitle: string, character: CharacterRow): string {
  return `# 作品
${workTitle}

# 人物
名前: ${character.name}
かな: ${character.kana || "(未設定)"}
役割: ${character.role || "(未設定)"}
年齢: ${character.age || "(未設定)"}
外見: ${character.appearance || "(未設定)"}
性格: ${character.personality || "(未設定)"}
背景: ${character.background || "(未設定)"}

# 依頼
この人物のキャラクター立ち絵。上半身〜膝上、正面寄り。背景はシンプル。`;
}
