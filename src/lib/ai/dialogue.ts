import { getEffectivePlan } from "@/lib/billing/store";
import { listCharacters } from "@/lib/characters/store";
import type { CharacterRow } from "@/lib/characters/types";
import type { DialogueLine } from "@/lib/dialogue/store";
import {
  callTextProvider,
  ClientCallRequiredError,
  isLocalProvider,
  isClientCallProvider,
} from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

/**
 * 人物同士の対話シミュレーション。
 * 作品の人物設定だけを根拠に、選ばれた人物同士の会話をセリフ形式で生成する。
 * 出力は「名前：セリフ」の行形式に固定し、サーバー側で構造化して保存する。
 */

export const DIALOGUE_MAX_TOKENS = 4000;
export const DIALOGUE_MIN_CHARACTERS = 2;
export const DIALOGUE_MAX_CHARACTERS = 6;

const DIALOGUE_SYSTEM = `あなたは小説の対話シミュレーションを行うアシスタントです。
与えられた人物設定だけを根拠に、人物同士の自然な会話をセリフで生成します。

出力の規則:
- 1行に1発言だけを書き、「名前：セリフ」の形式にしてください。名前は人物設定の名前をそのまま使います。
- 地の文・ト書きは最小限にし、必要な場合だけ「（…）」だけの行として書きます。説明文・前置き・後書き・見出しは書かないでください。
- 各人物の一人称・語尾・口調・語彙は、人物設定の性格・背景・メモに厳密に合わせ、人物ごとに明確に書き分けてください。
- 設定にない事実（新しい能力・過去・関係性）を発明しないでください。迷う場合は設定の範囲内で無難に振る舞わせてください。
- 会話は与えられた状況から自然に始め、指定された発言数の中で小さな山場や変化を作ってください。
- 登場する全員に最低1回は発言させてください。全員が同じ語尾・同じ言い回しにならないよう、人物ごとに口調を保ってください。
- 「本文での実際のセリフ例」が提示された人物については、その口調・一人称・語尾を最優先の手本にしてください。`;

/** 本文テキストから、その人物の実際のセリフらしい引用を最大3つ拾う（声のアンカー） */
export function findSampleLines(texts: string[], character: { name: string; aliases: string[] }): string[] {
  const names = [character.name, ...character.aliases].filter(Boolean);
  const found: string[] = [];
  const seen = new Set<string>();
  const push = (line: string) => {
    const trimmed = line.trim();
    if (trimmed.length >= 3 && trimmed.length <= 80 && !seen.has(trimmed)) {
      seen.add(trimmed);
      found.push(trimmed);
    }
  };
  for (const text of texts) {
    if (found.length >= 3) break;
    for (const name of names) {
      if (found.length >= 3) break;
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const before = new RegExp(`${escaped}[^「」\n]{0,16}「([^」]{3,80})」`, "g");
      const after = new RegExp(`「([^」]{3,80})」[^「」。\n]{0,16}${escaped}`, "g");
      for (const match of text.matchAll(before)) push(match[1]);
      for (const match of text.matchAll(after)) push(match[1]);
    }
  }
  return found.slice(0, 3);
}

async function loadWorkPlainTexts(userId: string, workId: string): Promise<string[]> {
  const { listUnits, getDocForOwnedUnit } = await import("@/lib/works/store");
  const units = await listUnits(userId, workId);
  const texts: string[] = [];
  let total = 0;
  for (const unit of units) {
    if (unit.kind === "volume" || unit.kind === "chapter") continue;
    const doc = await getDocForOwnedUnit(unit.id);
    if (!doc?.plainText) continue;
    texts.push(doc.plainText);
    total += doc.plainText.length;
    if (total > 200_000) break;
  }
  return texts;
}

function characterProfile(character: CharacterRow, sampleLines: string[] = []): string {
  const parts = [`## ${character.name}`];
  if (character.kana) parts.push(`読み: ${character.kana}`);
  if (character.aliases.length > 0) parts.push(`別名: ${character.aliases.join("、")}`);
  if (character.role) parts.push(`役割: ${character.role}`);
  if (character.age) parts.push(`年齢: ${character.age}`);
  if (character.appearance) parts.push(`外見: ${character.appearance}`);
  if (character.personality) parts.push(`性格: ${character.personality}`);
  if (character.background) parts.push(`背景: ${character.background}`);
  if (character.notes) parts.push(`メモ: ${character.notes}`);
  if (sampleLines.length > 0) {
    parts.push(`本文での実際のセリフ例:\n${sampleLines.map((line) => `「${line}」`).join("\n")}`);
  }
  return parts.join("\n");
}

export interface DialogueGenerateInput {
  workId: string;
  characterIds: string[];
  situation: string;
  /** 続きを生成する場合の既存のセリフ列 */
  existingLines?: DialogueLine[];
  /** 今回生成する発言数の目安 */
  turns?: number;
  /** 続きへの追加指示（例: ここで揉め始める） */
  direction?: string;
  providerId?: string;
  clientText?: string;
}

export interface DialogueGenerateResult {
  lines: DialogueLine[];
  provider: string;
  model: string;
}

/** AI の出力テキストを DialogueLine[] に構造化する */
export function parseDialogueLines(
  text: string,
  characters: Pick<CharacterRow, "id" | "name" | "aliases">[],
): DialogueLine[] {
  const byName = new Map<string, string>();
  for (const character of characters) {
    byName.set(character.name, character.id);
    for (const alias of character.aliases) byName.set(alias, character.id);
  }
  const lines: DialogueLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-・*]\s*/, "");
    if (!line) continue;
    if (line.startsWith("#")) continue;
    const match = line.match(/^(.{1,30}?)[：:]\s*(.+)$/);
    if (match && byName.has(match[1].trim())) {
      const name = match[1].trim();
      lines.push({ speakerId: byName.get(name) ?? null, name, text: match[2].trim() });
      continue;
    }
    // 名前が一致しない行は、括弧書きなら地の文、それ以外はノイズとして落とす
    if (line.startsWith("（") || line.startsWith("(")) {
      lines.push({ speakerId: null, name: "", text: line });
    }
  }
  return lines;
}

export async function generateDialogue(
  userId: string,
  input: DialogueGenerateInput,
): Promise<DialogueGenerateResult> {
  const situation = input.situation.trim();
  if (situation === "") throw new Error("シチュエーションを入力してください");
  const uniqueIds = [...new Set(input.characterIds)];
  if (uniqueIds.length < DIALOGUE_MIN_CHARACTERS) {
    throw new Error(`人物を${DIALOGUE_MIN_CHARACTERS}人以上選んでください`);
  }
  if (uniqueIds.length > DIALOGUE_MAX_CHARACTERS) {
    throw new Error(`人物は${DIALOGUE_MAX_CHARACTERS}人までです`);
  }
  const turns = Math.min(Math.max(input.turns ?? 10, 2), 30);

  const allCharacters = await listCharacters(userId, input.workId);
  const characters = uniqueIds
    .map((id) => allCharacters.find((character) => character.id === id))
    .filter((character): character is CharacterRow => Boolean(character));
  if (characters.length !== uniqueIds.length) {
    throw new Error("選択された人物の一部が見つかりません");
  }

  const plainTexts = await loadWorkPlainTexts(userId, input.workId).catch(() => [] as string[]);
  const samplesByCharacter = new Map(
    characters.map((character) => [character.id, findSampleLines(plainTexts, character)]),
  );

  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const existing = (input.existingLines ?? []).slice(-60);
  const user = [
    "# 登場人物",
    characters
      .map((character) => characterProfile(character, samplesByCharacter.get(character.id) ?? []))
      .join("\n\n"),
    "",
    "# 状況",
    situation,
    ...(existing.length > 0
      ? [
          "",
          "# ここまでの会話",
          existing
            .map((line) => (line.speakerId ? `${line.name}：${line.text}` : line.text))
            .join("\n"),
        ]
      : []),
    "",
    input.direction?.trim()
      ? `# 続きの指示\n${input.direction.trim()}`
      : "",
    existing.length > 0
      ? `上記の会話の続きを、${turns}発言ほど生成してください。`
      : `この状況から会話を始め、${turns}発言ほど生成してください。`,
  ]
    .filter((part) => part !== "")
    .join("\n");

  let text: string;
  if (input.clientText !== undefined && input.clientText.trim() !== "") {
    text = input.clientText;
  } else if (isClientCallProvider(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system: DIALOGUE_SYSTEM,
      user,
      maxTokens: DIALOGUE_MAX_TOKENS,
    });
  } else {
    const result = await callTextProvider({
      provider,
      system: DIALOGUE_SYSTEM,
      user,
      maxTokens: DIALOGUE_MAX_TOKENS,
      reasoningEffort: "low",
    });
    text = result.text;
    await recordAiUsage(userId, {
      textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
      costUsd: result.usage?.costUsd,
    });
  }

  const lines = parseDialogueLines(text, characters);
  if (lines.length === 0) {
    throw new Error("AI の出力からセリフを取り出せませんでした。もう一度お試しください");
  }
  return { lines, provider: provider.label, model: provider.model };
}
