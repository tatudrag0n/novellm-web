import { z } from "zod";
import type { ProviderProtocol } from "./types";

export type { ProviderProtocol };

export const providerProtocolSchema = z.enum([
  "openai_chat",
  "anthropic_messages",
  "openai_responses",
  "openai_images",
  "openrouter_images",
]);

export const providerKindSchema = z.enum(["text", "image"]);

export const providerInputSchema = z.object({
  id: z.uuid().optional(),
  provider: z.string().min(1).max(50),
  label: z.string().min(1).max(100),
  baseUrl: z.url().max(500),
  model: z.string().min(1).max(200),
  protocol: providerProtocolSchema.default("openai_chat"),
  kind: providerKindSchema.default("text"),
  /** 新規登録時は必須。編集時は空なら既存キーを維持する */
  apiKey: z.string().min(1).max(500).optional(),
});

export type ProviderInput = z.infer<typeof providerInputSchema>;

export const testConnectionSchema = z.object({
  id: z.uuid().optional(),
  baseUrl: z.url().max(500).optional(),
  model: z.string().min(1).max(200).optional(),
  protocol: providerProtocolSchema.optional(),
  apiKey: z.string().min(1).max(500).optional(),
});

export type TestConnectionInput = z.infer<typeof testConnectionSchema>;

export const listModelsSchema = z.object({
  id: z.uuid().optional(),
  baseUrl: z.url().max(500).optional(),
  protocol: providerProtocolSchema.optional(),
  kind: providerKindSchema.optional(),
  apiKey: z.string().min(1).max(1000).optional(),
});

export type ListModelsInput = z.infer<typeof listModelsSchema>;

/**
 * base URL の制限。
 * 本番は https のみ。開発時は localhost / 127.0.0.1 の http を許可する。
 */
export function isAllowedBaseUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  return url.hostname === "localhost" || url.hostname === "127.0.0.1";
}

export function validateProviderInput(input: unknown):
  | { ok: true; value: ProviderInput }
  | { ok: false; error: string } {
  const parsed = providerInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join(" / ") };
  }
  if (!isAllowedBaseUrl(parsed.data.baseUrl)) {
    return {
      ok: false,
      error: "base URL は https のみ許可されます(開発時は localhost / 127.0.0.1 の http も可)",
    };
  }
  return { ok: true, value: parsed.data };
}
