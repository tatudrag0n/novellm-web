import { getEffectivePlan } from "@/lib/billing/store";
import { aiLimits } from "@/lib/billing/plans";
import { getDoc } from "@/lib/works/store";
import { callTextProvider, extractJson, isSarashina, isLocalProvider, ClientCallRequiredError } from "./client";
import { PROOFREAD_SYSTEM, proofreadUser } from "./prompts";
import { insertFindings, type AiFindingRow, type NormalizedFinding } from "./store";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface ProofreadInput {
  unitId: string;
  scope: "unit" | "selection";
  selectionText?: string;
  providerId?: string;
  clientText?: string;
}

export interface ProofreadResult {
  findings: AiFindingRow[];
  provider: string;
  model: string;
}

const KINDS = new Set(["誤字", "誤用", "文法", "表記"]);

export function normalizeFindings(raw: unknown, source: string): NormalizedFinding[] {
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

export async function runProofread(
  userId: string,
  input: ProofreadInput,
): Promise<ProofreadResult> {
  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) {
    throw new Error("AI が利用できません。AI設定を確認してください。");
  }
  const doc = await getDoc(userId, input.unitId);
  const sourceText =
    input.scope === "selection" ? (input.selectionText ?? "").trim() : (doc?.plainText ?? "").trim();
  if (sourceText === "") throw new Error("対象の本文がありません");

  const text = sourceText.slice(0, aiLimits(plan).maxInputChars);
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
    system: PROOFREAD_SYSTEM,
    user: proofreadUser(text),
    maxTokens: 16000,
  });
} else {
  const result = await callTextProvider({
    provider,
    system: PROOFREAD_SYSTEM,
    user: proofreadUser(text),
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
  const findings = normalizeFindings(parsed.findings, sourceText);
  const rows = await insertFindings(userId, input.unitId, "proofread", findings);
  return { findings: rows, provider: provider.label, model: provider.model };
}
