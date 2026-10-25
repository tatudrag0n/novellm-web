import { providerHeaders } from "@/lib/byok/headers";
import type { ProviderWithKey } from "@/lib/byok/types";

export interface TextCallRequest {
  provider: ProviderWithKey;
  system: string;
  user: string;
  maxTokens?: number;
}

export interface TextCallResult {
  text: string;
}

/** LLM 応答から JSON を抽出する(コードフェンスや前後文を許容) */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) {
      try {
        return JSON.parse(fence[1].trim());
      } catch {
        // 続けて本体抽出へ
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("応答から JSON を抽出できませんでした");
  }
}

function tokenParam(baseUrl: string, model: string): "max_tokens" | "max_completion_tokens" {
  return /sarashina/i.test(baseUrl) || /sarashina/i.test(model)
    ? "max_completion_tokens"
    : "max_tokens";
}

async function readError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text) as { error?: { message?: string } };
      return json.error?.message ?? text.slice(0, 300);
    } catch {
      return text.slice(0, 300);
    }
  } catch {
    return "";
  }
}

/**
 * ユーザーの BYOK キーでテキスト生成を呼ぶ。
 * OpenAI Chat / Anthropic Messages / OpenAI Responses の 3 プロトコルに対応。
 */
export async function callTextProvider(
  req: TextCallRequest,
  timeoutMs = 120_000,
): Promise<TextCallResult> {
  const base = req.provider.baseUrl.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    let text = "";

    if (req.provider.protocol === "anthropic_messages") {
      res = await fetch(`${base}/messages`, {
        method: "POST",
        headers: {
          ...providerHeaders(base, req.provider.apiKey, "x-api-key"),
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: req.provider.model,
          max_tokens: req.maxTokens ?? 4000,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as {
        content?: Array<{ type?: string; text?: string }>;
        error?: { message?: string };
      } | null;
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${data?.error?.message ?? (await readError(res))}`);
      text = (data?.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n");
    } else if (req.provider.protocol === "openai_responses") {
      res = await fetch(`${base}/responses`, {
        method: "POST",
        headers: providerHeaders(base, req.provider.apiKey),
        body: JSON.stringify({
          model: req.provider.model,
          input: `${req.system}\n\n${req.user}`,
          max_output_tokens: req.maxTokens ?? 4000,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as {
        output_text?: string;
        output?: Array<{ content?: Array<{ text?: string }> }>;
        error?: { message?: string };
      } | null;
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${data?.error?.message ?? (await readError(res))}`);
      text =
        data?.output_text ??
        (data?.output ?? [])
          .flatMap((o) => o.content ?? [])
          .map((c) => c.text ?? "")
          .join("");
    } else {
      const body: Record<string, unknown> = {
        model: req.provider.model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        temperature: 0.2,
      };
      if (req.maxTokens) {
        body[tokenParam(base, req.provider.model)] = req.maxTokens;
      }
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: providerHeaders(base, req.provider.apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        error?: { message?: string };
      } | null;
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${data?.error?.message ?? (await readError(res))}`);
      text = data?.choices?.[0]?.message?.content ?? "";
    }

    if (text.trim() === "") throw new Error("AI 応答が空でした");
    return { text };
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") throw new Error("AI の応答がタイムアウトしました");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
