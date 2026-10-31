import { getEffectivePlan } from "@/lib/billing/store";
import { getDoc } from "@/lib/works/store";
import { callTextProvider, isSarashina, isLocalProvider, ClientCallRequiredError } from "./client";
import { GENERATE_SYSTEM, generateUser } from "./prompts";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";

export interface GenerateInput {
  unitId: string;
  instruction: string;
  providerId?: string;
  clientText?: string;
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
    system: GENERATE_SYSTEM,
    user: generateUser(context, input.instruction.trim()),
    maxTokens: 8000,
  });
} else {
  const result = await callTextProvider({
    provider,
    system: GENERATE_SYSTEM,
    user: generateUser(context, input.instruction.trim()),
    maxTokens: 8000,
    reasoningEffort: "low",
  });
  resultText = result.text;
  await recordAiUsage(userId, {
    textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
    costUsd: result.usage?.costUsd,
  });
}
return { text: resultText.trim(), provider: provider.label, model: provider.model };
}
