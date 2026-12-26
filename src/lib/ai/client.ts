import {
  formatProviderError,
  isMistral,
  normalizeProviderBaseUrl,
  providerHeaders,
  resolveProviderProtocol,
} from "@/lib/byok/headers";
import { fixRejectedChatParams, samplingParams } from "@/lib/byok/chat-params";
import { isLocalHostname, isPrivateOrLocalBaseUrl } from "@/lib/byok/host";
import type { ProviderWithKey } from "@/lib/byok/types";
import { messageContentToString } from "./content";

export interface TextCallRequest {
  provider: ProviderWithKey;
  system: string;
  user: string;
  messages?: Array<{ role: "user" | "assistant"; content: string }>;
  maxTokens?: number;
  /**
   * 推論モデルの思考量。校正・分類のような用途では "low" にして
   * 応答時間とトークン消費を抑える。未対応のプロバイダーでは無視される。
   */
  reasoningEffort?: "low" | "medium" | "high";
}

/** ローカル実行の LM Studio / Ollama 等はサーバーから到達できないため、クライアント側から直接呼び出す必要がある。 */
export function isLocalProvider(baseUrl: string): boolean {
  try {
    return isLocalHostname(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}
export function isClientCallProvider(baseUrl: string): boolean {
  // ローカル / プライベートネットワーク（LAN・Tailscale 等）の
  // カスタムエンドポイントはサーバーから到達できないため、
  // ブラウザから直接呼び出す
  if (isPrivateOrLocalBaseUrl(baseUrl)) return true;
  // 旧プリセットで保存済みのプロバイダーは、データセンター IP から
  // 403 になるためクライアント側から直接呼び出す（新規追加の選択肢には出さない）
  return /sarashina/i.test(baseUrl);
}

export class ClientCallRequiredError extends Error {
  data: {
    provider: { baseUrl: string; model: string; apiKey: string; protocol: string };
    system: string;
    user: string;
    messages?: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens: number;
  };
  constructor(data: ClientCallRequiredError["data"]) {
    super("CLIENT_CALL_REQUIRED");
    this.name = "ClientCallRequiredError";
    this.data = data;
  }
}

/**
 * 会話履歴を LLM プロバイダーへ渡せる形に整える。
 * - 先頭が assistant の場合は除外 (Anthropic など多くの API が user 開始を要求)
 * - 同一ロールが連続する場合は結合
 * - 空メッセージは除外
 */
export function sanitizeConversationMessages(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
): Array<{ role: "user" | "assistant"; content: string }> {
  const result: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const msg of messages) {
    const trimmed = msg.content.trim();
    if (!trimmed) continue;
    if (result.length === 0 && msg.role !== "user") {
      continue;
    }
    const prev = result[result.length - 1];
    if (prev && prev.role === msg.role) {
      prev.content = `${prev.content}\n\n${trimmed}`;
    } else {
      result.push({ role: msg.role, content: trimmed });
    }
  }
  return result;
}
export interface TextCallResult {
  usage?: {
    inputTokens: number;
    outputTokens: number;
    costUsd?: number;
  };
}

export interface TextCallResult {
  text: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    costUsd?: number;
  };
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

/**
 * ユーザーの BYOK キーでテキスト生成を呼ぶ。
 * OpenAI Chat / Anthropic Messages / OpenAI Responses の 3 プロトコルに対応。
 */
export async function callTextProvider(
  req: TextCallRequest,
  timeoutMs = 120_000,
): Promise<TextCallResult> {
  const base = normalizeProviderBaseUrl(req.provider.baseUrl);
  // Mistral は保存済み protocol によらず Chat Completions で呼ぶ
  const protocol = resolveProviderProtocol(base, req.provider.protocol);
  const startedAt = Date.now();
  console.log(
    `[ai] start provider=${req.provider.label} model=${req.provider.model} protocol=${protocol} inputChars=${req.user.length}`,
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    let text = "";
    let usage: TextCallResult["usage"];

    if (protocol === "anthropic_messages") {
      const messages =
        req.messages && req.messages.length > 0
          ? sanitizeConversationMessages(req.messages)
          : [{ role: "user" as const, content: req.user }];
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
          messages,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { message?: string };
        detail?: string;
        message?: string;
      } | null;
      if (!res.ok) throw new Error(formatProviderError(res.status, data?.detail ?? data?.message ?? data?.error?.message ?? ""));
      text = (data?.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n");
      if (data?.usage) {
        usage = {
          inputTokens: data.usage.input_tokens ?? 0,
          outputTokens: data.usage.output_tokens ?? 0,
        };
      }
    } else if (protocol === "openai_responses") {
      const promptInput =
        req.messages && req.messages.length > 0
          ? `${req.system}\n\n` +
            req.messages
              .map((m) => `${m.role === "user" ? "# ユーザー" : "# アシスタント"}\n${m.content}`)
              .join("\n\n")
          : `${req.system}\n\n${req.user}`;
      res = await fetch(`${base}/responses`, {
        method: "POST",
        headers: providerHeaders(base, req.provider.apiKey),
        body: JSON.stringify({
          model: req.provider.model,
          input: promptInput,
          max_output_tokens: req.maxTokens ?? 4000,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as {
        output_text?: string;
        output?: Array<{ content?: Array<{ text?: string }> }>;
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { message?: string };
        detail?: string;
        message?: string;
      } | null;
      if (!res.ok) throw new Error(formatProviderError(res.status, data?.detail ?? data?.message ?? data?.error?.message ?? ""));
      text =
        data?.output_text ??
        (data?.output ?? [])
          .flatMap((o) => o.content ?? [])
          .map((c) => c.text ?? "")
          .join("");
      if (data?.usage) {
        usage = {
          inputTokens: data.usage.input_tokens ?? 0,
          outputTokens: data.usage.output_tokens ?? 0,
        };
      }
    } else {
      type ChatResponse = {
        choices?: Array<{
          finish_reason?: string | null;
          message?: {
            // 文字列が一般的だが、配列 ([{type:"text",text:...}]) で返す
            // ゲートウェイやローカル LLM もあるため unknown で受けて正規化する
            content?: unknown;
            reasoning_content?: string | null;
          };
        }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          cost?: number;
        };
        error?: { message?: string };
        detail?: string;
        message?: string;
      };
      // 推論モデルは思考トークンで上限を使い切ることがあるため、
      // 空応答 + finish_reason=length なら上限を増やして 1 回だけ再試行する
      let attemptTokens = req.maxTokens ?? 4000;
      // パラメータ起因の 400 / 422 に対する外し再試行は全体で 1 回だけ。
      // 長さ不足の再試行で body を組み直すときも、外したパラメータを
      // 戻さないよう覚えておく
      let paramRetryUsed = false;
      let droppedParams = new Set<string>();
      let tokenParamOverride: "max_tokens" | "max_completion_tokens" | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const conversation =
          req.messages && req.messages.length > 0
            ? req.messages
            : [{ role: "user" as const, content: req.user }];
        const body: Record<string, unknown> = {
          model: req.provider.model,
          messages: [
            { role: "system", content: req.system },
            ...conversation,
          ],
          // reasoning_effort と temperature は同時送信しない
          // （reasoning 系モデルが 400 で拒否する。chat-params.ts 参照）。
          // Mistral は reasoning_effort を受け付けず 422 になるため送らず、
          // その場合は temperature 側を使う
          ...samplingParams(
            req.reasoningEffort && !isMistral(base) ? req.reasoningEffort : undefined,
          ),
          // 一部のゲートウェイは既定でストリーミングになるため明示する
          stream: false,
        };
        if (attemptTokens) {
          body[tokenParamOverride ?? tokenParam(base, req.provider.model)] = attemptTokens;
        }
        for (const key of droppedParams) delete body[key];
        res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: providerHeaders(base, req.provider.apiKey),
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        // それでもパラメータ起因の 400 / 422 が返ったら、エラー本文で
        // 言及された任意パラメータを外して 1 回だけ再試行する
        if ((res.status === 400 || res.status === 422) && !paramRetryUsed) {
          const raw = await res.clone().text().catch(() => "");
          const retryBody = fixRejectedChatParams(body, raw);
          if (retryBody) {
            paramRetryUsed = true;
            droppedParams = new Set(
              Object.keys(body).filter((key) => !(key in retryBody)),
            );
            if ("max_completion_tokens" in retryBody && !("max_completion_tokens" in body)) {
              tokenParamOverride = "max_completion_tokens";
            } else if ("max_tokens" in retryBody && !("max_tokens" in body)) {
              tokenParamOverride = "max_tokens";
            }
            console.log("[ai] retry without unsupported parameter");
            res = await fetch(`${base}/chat/completions`, {
              method: "POST",
              headers: providerHeaders(base, req.provider.apiKey),
              body: JSON.stringify(retryBody),
              signal: controller.signal,
            });
          }
        }

        const rawBody = await res.text();
        let data: ChatResponse | null = null;
        try {
          data = JSON.parse(rawBody) as ChatResponse;
        } catch {
          data = null;
        }
        if (!res.ok) {
          throw new Error(formatProviderError(res.status, data?.detail ?? data?.message ?? data?.error?.message ?? rawBody.slice(0, 300)));
        }
        const choice = data?.choices?.[0];
        text = messageContentToString(choice?.message?.content);
        if (data?.usage) {
          usage = {
            inputTokens: data.usage.prompt_tokens ?? 0,
            outputTokens: data.usage.completion_tokens ?? 0,
            costUsd: data.usage.cost,
          };
        }
        const finishReason = choice?.finish_reason ?? null;
        if (text.trim() !== "" || finishReason !== "length" || attempt === 1) {
          if (text.trim() === "") {
            console.error(
              `[ai] empty finish_reason=${finishReason} content-type=${res.headers.get("content-type") ?? ""} raw=${rawBody.slice(0, 600)}`,
            );
          }
          break;
        }
        attemptTokens = Math.min(attemptTokens * 4, 32_000);
        console.log(`[ai] length limit hit, retrying with maxTokens=${attemptTokens}`);
      }
    }

    if (!usage || (usage.inputTokens === 0 && usage.outputTokens === 0)) {
      // usage を返さないプロバイダー向けの概算(日本語は 1 文字 ≒ 0.7 トークン)
      usage = {
        inputTokens: Math.ceil(req.user.length * 0.7),
        outputTokens: Math.ceil(text.length * 0.7),
      };
    }
    if (text.trim() === "") throw new Error("AI 応答が空でした");
    console.log(`[ai] done status=200 elapsedMs=${Date.now() - startedAt} outputChars=${text.length}`);
    return { text, usage };
  } catch (e) {
    const err = e as Error;
    console.error(`[ai] error elapsedMs=${Date.now() - startedAt} name=${err.name} message=${err.message}`);
    if (err.name === "AbortError") throw new Error("AI の応答がタイムアウトしました");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
