import type { ProviderProtocol } from "./validate";
import {
  formatProviderError,
  normalizeProviderBaseUrl,
  providerHeaders,
  resolveProviderProtocol,
} from "./headers";

export interface TestTarget {
  baseUrl: string;
  model: string;
  protocol: ProviderProtocol;
  apiKey: string;
}

export interface TestResult {
  ok: boolean;
  message: string;
}

function truncate(text: string, max = 300): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

async function readError(res: Response): Promise<string> {
  try {
    const body = await res.text();
    try {
      const json = JSON.parse(body) as {
        detail?: string;
        message?: string;
        error?: { message?: string } | string;
      };
      const msg =
        json.detail ??
        json.message ??
        (typeof json.error === "string" ? json.error : json.error?.message);
      if (msg) return truncate(msg);
    } catch {
      // JSON でなければ本文をそのまま出す
    }
    return truncate(body);
  } catch {
    return "";
  }
}

/**
 * プロバイダーへの疎通確認。
 * 生成は最小限にし、モデル名・キー・エンドポイントの誤りを検出する。
 */
export async function testConnection(
  target: TestTarget,
  timeoutMs = 20_000,
): Promise<TestResult> {
  const base = normalizeProviderBaseUrl(target.baseUrl);
  // Mistral は保存済み protocol によらず Chat Completions で呼ぶ
  const protocol = resolveProviderProtocol(base, target.protocol);
  if (protocol === "openai_images" || protocol === "openrouter_images") {
    return {
      ok: false,
      message: "画像プロバイダーの接続テストは未対応です。表紙・キャラクター画像の生成から確認してください。",
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    if (protocol === "anthropic_messages") {
      res = await fetch(`${base}/messages`, {
        method: "POST",
        headers: {
          ...providerHeaders(base, target.apiKey, "x-api-key"),
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: target.model,
          max_tokens: 8,
          messages: [{ role: "user", content: "Reply with OK." }],
        }),
        signal: controller.signal,
      });
    } else if (protocol === "openai_responses") {
      res = await fetch(`${base}/responses`, {
        method: "POST",
        headers: providerHeaders(base, target.apiKey),
        body: JSON.stringify({
          model: target.model,
          input: "Reply with OK.",
          max_output_tokens: 16,
        }),
        signal: controller.signal,
      });
    } else {
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: providerHeaders(base, target.apiKey),
        body: JSON.stringify({
          model: target.model,
          messages: [{ role: "user", content: "Reply with OK." }],
          max_tokens: 8,
        }),
        signal: controller.signal,
      });
    }

    if (!res.ok) {
      const detail = await readError(res);
      return { ok: false, message: formatProviderError(res.status, detail) };
    }
    return { ok: true, message: "接続に成功しました" };
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") {
      return { ok: false, message: "タイムアウトしました(20秒)" };
    }
    return { ok: false, message: err.message };
  } finally {
    clearTimeout(timer);
  }
}
