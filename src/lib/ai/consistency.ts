import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { listCharacters } from "@/lib/characters/store";
import type { CharacterRow } from "@/lib/characters/types";
import { getDoc, getUnitWorkId } from "@/lib/works/store";
import { callTextProvider, extractJson, isSarashina, isLocalProvider, ClientCallRequiredError } from "./client";
import { CONSISTENCY_SYSTEM, consistencyUser } from "./prompts";
import { insertFindings, type AiFindingRow, type NormalizedFinding } from "./store";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface ConsistencyInput {
  unitId: string;
  providerId?: string;
  clientText?: string;
}

export interface ConsistencyResult {
  findings: AiFindingRow[];
  provider: string;
  model: string;
  characterCount: number;
}

const KINDS = new Set(["設定矛盾", "名称", "年齢", "外見", "関係"]);

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function formatCharacters(characters: CharacterRow[]): string {
  return characters
    .slice(0, 30)
    .map((c) => {
      const parts = [
        `名前: ${c.name}${c.kana ? `(${c.kana})` : ""}`,
        c.aliases.length > 0 ? `別名: ${c.aliases.join(", ")}` : "",
        c.role ? `役割: ${c.role}` : "",
        c.age ? `年齢: ${c.age}` : "",
        c.appearance ? `外見: ${truncate(c.appearance, 300)}` : "",
        c.personality ? `性格: ${truncate(c.personality, 300)}` : "",
        c.background ? `背景: ${truncate(c.background, 300)}` : "",
      ].filter((p) => p !== "");
      return `- ${parts.join(" / ")}`;
    })
    .join("\n");
}

export function normalizeConsistencyFindings(raw: unknown, source: string): NormalizedFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: NormalizedFinding[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const quote = typeof obj.quote === "string" ? obj.quote.trim() : "";
    if (!quote || quote.length > 80 || !source.includes(quote)) continue;
    const reason = typeof obj.reason === "string" ? obj.reason.trim() : "";
    if (!reason) continue;
    const suggestion =
      typeof obj.suggestion === "string" && obj.suggestion.trim() !== "" ? obj.suggestion : null;
    const kindRaw = typeof obj.kind === "string" ? obj.kind.trim() : "";
    const kind = KINDS.has(kindRaw) ? kindRaw : "その他";
    const uncertaintyRaw =
      typeof obj.uncertainty === "number" ? obj.uncertainty : Number(obj.uncertainty);
    const uncertainty = Number.isFinite(uncertaintyRaw)
      ? Math.min(1, Math.max(0, uncertaintyRaw))
      : 0.5;
    const key = `${quote}|${reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, quote, reason, suggestion, uncertainty });
    if (out.length >= 20) break;
  }
  return out;
}

export async function runConsistency(
  userId: string,
  input: ConsistencyInput,
): Promise<ConsistencyResult> {
  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) {
    throw new Error("AI が利用できません。AI設定を確認してください。");
  }
  const workId = await getUnitWorkId(userId, input.unitId);
  const [doc, characters] = await Promise.all([
    getDoc(userId, input.unitId),
    listCharacters(userId, workId),
  ]);
  const text = (doc?.plainText ?? "").trim();
  if (text === "") throw new Error("対象の本文がありません");
  if (characters.length === 0) {
    throw new Error("人物設定が未登録です。先に「人物設定」で人物を追加してください。");
  }

  let resultText: string;
if (input.clientText) {
  resultText = input.clientText;
} else if (isSarashina(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
  throw new ClientCallRequiredError({
    provider: {
      baseUrl: provider.baseUrl,
      model: provider.model,
      apiKey: provider.apiKey,
      protocol: provider.protocol,
    },
    system: CONSISTENCY_SYSTEM,
    user: consistencyUser(
      formatCharacters(characters),
      text.slice(0, aiLimits(plan).maxInputChars),
    ),
    maxTokens: 16000,
  });
} else {
  const result = await callTextProvider({
    provider,
    system: CONSISTENCY_SYSTEM,
    user: consistencyUser(
      formatCharacters(characters),
      text.slice(0, aiLimits(plan).maxInputChars),
    ),
    maxTokens: 16000,
    reasoningEffort: "low",
  });
  resultText = result.text;
  await recordAiUsage(userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });
}
const parsed = extractJson(resultText) as { findings?: unknown };
  const findings = normalizeConsistencyFindings(parsed.findings, text);
  const rows = await insertFindings(userId, input.unitId, "setting", findings);
  return {
    findings: rows,
    provider: provider.label,
    model: provider.model,
    characterCount: characters.length,
  };
}
