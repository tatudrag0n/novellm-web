import { getDefaultProviderWithKey } from "@/lib/byok/store";
import { getDoc } from "@/lib/works/store";
import { callTextProvider } from "./client";
import { GENERATE_SYSTEM, generateUser } from "./prompts";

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
  const provider = await getDefaultProviderWithKey(userId, input.providerId);
  if (!provider) {
    throw new Error("AI プロバイダーが未設定です。AI設定で登録してください。");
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
  return { text: result.text.trim(), provider: provider.label, model: provider.model };
}
