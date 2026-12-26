import { z } from "zod";
import { isPrivateHostname } from "./host";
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
 * 公開ホストは https のみ（キーの平文送信を防ぐ）。
 * ローカル / プライベートネットワーク（LAN・Tailscale 等）の
 * カスタムエンドポイントは http も許可する。その場合の呼び出しは
 * サーバーではなくブラウザから直接行う（client.ts 参照）。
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
  return isPrivateHostname(url.hostname);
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
      error:
        "base URL は https のみ許可されます(ローカル / LAN / Tailscale 等のプライベートネットワークは http も可)",
    };
  }
  return { ok: true, value: parsed.data };
}
