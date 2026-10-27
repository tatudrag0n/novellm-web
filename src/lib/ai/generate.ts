import { getEffectivePlan } from "@/lib/billing/store";
import { getDoc } from "@/lib/works/store";
import { callTextProvider } from "./client";
import { GENERATE_SYSTEM, generateUser } from "./prompts";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface GenerateInput {
  unitId: string;
  instruction: string;
  providerId?: string;
}

export interface GenerateResult {
  text: string;
  provider: string;
  model: string;
}

export async function runGenerate(userId: string, input: GenerateInput): Promise<GenerateResult> {
  const plan = await getEffectivePlan(userId);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) {
    throw new Error("AI が利用できません。AI設定を確認してください。");
  }
  if (input.instruction.trim() === "") throw new Error("指示を入力してください");

  const doc = await getDoc(userId, input.unitId);
  const context = (doc?.plainText ?? "").slice(-6000);
  const result = await callTextProvider({
    provider,
    system: GENERATE_SYSTEM,
    user: generateUser(context, input.instruction.trim()),
    maxTokens: 8000,
    reasoningEffort: "low",
  });
  await recordAiUsage(userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });
  return { text: result.text.trim(), provider: provider.label, model: provider.model };
}
