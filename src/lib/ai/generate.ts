import { getEffectivePlan } from "@/lib/billing/store";
import { getDoc, getUnitWorkId } from "@/lib/works/store";
import { listCharactersForWork } from "@/lib/characters/store";
import { listTermsForWork } from "@/lib/world/store";
import { callTextProvider, isClientCallProvider, isLocalProvider, ClientCallRequiredError } from "./client";
import {
  GENERATE_SYSTEM,
  generateUser,
  type GenerateContextBlocks,
  type GenerateLength,
  type GenerateMode,
} from "./prompts";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

/** 文脈として渡す本文末尾の最大文字数 */
export const GENERATE_CONTEXT_CHARS = 6000;
/** 文脈に載せる人物の最大件数 */
export const GENERATE_MAX_CHARACTERS = 20;
/** 文脈に載せる世界観用語の最大件数 */
export const GENERATE_MAX_TERMS = 30;
/** 人物ブロックの最大文字数 */
export const GENERATE_CHARACTERS_BLOCK_CHARS = 1200;
/** 世界観ブロックの最大文字数 */
export const GENERATE_WORLD_BLOCK_CHARS = 2000;
/** 1 項目あたりの説明文の最大文字数 */
export const GENERATE_CONTEXT_ITEM_CHARS = 100;

export interface GenerateInput {
  unitId: string;
  instruction: string;
  providerId?: string;
  clientText?: string;
  /** 生成モード。省略時は "continue"(直前の本文の続き) */
  mode?: GenerateMode;
  /** 長さの目安。省略時は "normal"(約 800 文字) */
  length?: GenerateLength;
  /** true のとき作品の人物・世界観用語をプロンプトに含める */
  useContext?: boolean;
}

export interface GenerateResult {
  text: string;
  provider: string;
  model: string;
}

const CODE_FENCE_OPEN = /^\s*```[^\n]*\n/;
const CODE_FENCE_CLOSE = /\n?```\s*$/;
/** AI が付ける「本文:」「続き:」等の 1 行ラベル */
const LEADING_LABEL = /^(?:本文|続き|生成結果|回答)\s*[:：]\s*/;

/** 生成結果の正規化(改行統一・コードフェンス除去・前後の余白除去) */
export function normalizeGeneratedText(text: string): string {
  const base = (text ?? "").replace(/\r\n?/g, "\n").trim();
  if (base === "") return "";
  let out = base;
  if (CODE_FENCE_OPEN.test(out) && CODE_FENCE_CLOSE.test(out)) {
    const unwrapped = out.replace(CODE_FENCE_OPEN, "").replace(CODE_FENCE_CLOSE, "").trim();
    if (unwrapped !== "") out = unwrapped;
  } else {
    out = out.replace(/^\s*```[^\n]*(\n|$)/, "").replace(/\n?```\s*$/, "").trim();
  }
  // フェンスを剥がした結果、ラベルだけの行が先頭に残った場合に落とす
  const withoutLabel = out.replace(LEADING_LABEL, "");
  if (withoutLabel.trim() !== "") out = withoutLabel.trim();
  return out;
}

function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 1))}…`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 人物(名前・読み・役割)を箇条書きにする。最大 GENERATE_MAX_CHARACTERS 件 */
export function buildCharactersBlock(
  rows: { name: string; kana?: string; role?: string; isActive?: boolean }[],
): string {
  const lines: string[] = [];
  for (const row of rows) {
    if (lines.length >= GENERATE_MAX_CHARACTERS) break;
    if (row.isActive === false) continue;
    const name = oneLine(row.name ?? "");
    if (name === "") continue;
    const kana = oneLine(row.kana ?? "");
    const role = clip(oneLine(row.role ?? ""), GENERATE_CONTEXT_ITEM_CHARS);
    const head = kana ? `${name}(${kana})` : name;
    lines.push(role ? `- ${head}: ${role}` : `- ${head}`);
  }
  return clip(lines.join("\n"), GENERATE_CHARACTERS_BLOCK_CHARS);
}

/** 世界観用語(用語・読み・説明)を箇条書きにする。最大 GENERATE_MAX_TERMS 件 */
export function buildWorldBlock(
  rows: { term: string; reading?: string; description?: string }[],
): string {
  const lines: string[] = [];
  for (const row of rows) {
    if (lines.length >= GENERATE_MAX_TERMS) break;
    const term = oneLine(row.term ?? "");
    if (term === "") continue;
    const reading = oneLine(row.reading ?? "");
    const description = clip(oneLine(row.description ?? ""), GENERATE_CONTEXT_ITEM_CHARS);
    const head = reading ? `${term}(${reading})` : term;
    lines.push(description ? `- ${head}: ${description}` : `- ${head}`);
  }
  return clip(lines.join("\n"), GENERATE_WORLD_BLOCK_CHARS);
}

/** 作品の人物・世界観用語を集めて文脈ブロックにする(所有者確認込み) */
export async function loadContextBlocks(
  userId: string,
  unitId: string,
): Promise<GenerateContextBlocks | undefined> {
  const workId = await getUnitWorkId(userId, unitId);
  const [characters, terms] = await Promise.all([
    listCharactersForWork(workId),
    listTermsForWork(workId),
  ]);
  const blocks: GenerateContextBlocks = {};
  const characterBlock = buildCharactersBlock(characters);
  if (characterBlock !== "") blocks.characters = characterBlock;
  const worldBlock = buildWorldBlock(terms);
  if (worldBlock !== "") blocks.world = worldBlock;
  if (!blocks.characters && !blocks.world) return undefined;
  return blocks;
}

export async function runGenerate(userId: string, input: GenerateInput): Promise<GenerateResult> {
  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) {
    throw new Error("AI が利用できません。AI設定を確認してください。");
  }
  if (input.instruction.trim() === "") throw new Error("指示を入力してください");

  const mode: GenerateMode = input.mode ?? "continue";
  const length: GenerateLength = input.length ?? "normal";

  const doc = await getDoc(userId, input.unitId);
  const context = (doc?.plainText ?? "").slice(-GENERATE_CONTEXT_CHARS);
  const contextBlocks = input.useContext ? await loadContextBlocks(userId, input.unitId) : undefined;
  const user = generateUser(context, input.instruction.trim(), { mode, length, contextBlocks });

  let resultText: string;
  if (input.clientText) {
    resultText = input.clientText;
  } else if (isClientCallProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system: GENERATE_SYSTEM,
      user,
      maxTokens: 8000,
    });
  } else {
    const result = await callTextProvider({
      provider,
      system: GENERATE_SYSTEM,
      user,
      maxTokens: 8000,
      reasoningEffort: "low",
    });
    resultText = result.text;
    await recordAiUsage(userId, {
      textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
      costUsd: result.usage?.costUsd,
    });
  }

  return {
    text: normalizeGeneratedText(resultText),
    provider: provider.label,
    model: provider.model,
  };
}
