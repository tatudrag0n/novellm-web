"use client";

import { fixRejectedChatParams, samplingParams } from "@/lib/byok/chat-params";
import { formatProviderError, normalizeProviderBaseUrl } from "@/lib/byok/headers";
import { listModels, type ListModelsResult } from "@/lib/byok/list-models";
import type { ProviderKind } from "@/lib/byok/types";
import { messageContentToString } from "./content";

/** fetch のネットワーク失敗時にユーザーへ出す日本語メッセージ */
export const NETWORK_ERROR_MESSAGE = "通信に失敗しました。接続を確認して、もう一度送ってください。";

/**
 * fetch のネットワーク失敗はブラウザごとに生の TypeError
 * (WebKit: "Load failed" / Chromium: "Failed to fetch") になるため、
 * そのまま画面に出さず日本語メッセージへ変換する。
 */
function toNetworkError(e: unknown): Error {
  if (e instanceof TypeError) return new Error(NETWORK_ERROR_MESSAGE);
  return e instanceof Error ? e : new Error(String(e));
}

export async function testClientProvider(
  baseUrl: string,
  model: string,
  apiKey: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const base = normalizeProviderBaseUrl(baseUrl);
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 8,
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, message: formatProviderError(res.status, text.slice(0, 200)) };
    }
    return { ok: true, message: "接続に成功しました" };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
/**
 * ローカル（LM Studio / Ollama）やクライアント直接呼び出し対象の
 * モデル一覧取得。サーバーからは届かないためブラウザから直接叩く。
 */
export async function fetchClientModels(
  baseUrl: string,
  kind: ProviderKind,
  apiKey: string,
): Promise<ListModelsResult> {
  try {
    return await listModels({ baseUrl, protocol: "openai_chat", kind, apiKey });
  } catch (e) {
    return { ok: false, message: toNetworkError(e).message, models: [] };
  }
}

export async function callClientProvider(
  provider: { baseUrl: string; model: string; apiKey: string },
  request: {
    system: string;
    user: string;
    messages?: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens: number;
  },
): Promise<string> {
  const base = normalizeProviderBaseUrl(provider.baseUrl);
  const conversation =
    request.messages && request.messages.length > 0
      ? request.messages
      : [{ role: "user" as const, content: request.user }];
  // クライアント実行経路は reasoning_effort を渡さないため temperature
  // 既定値を使うが、reasoning 系モデルは temperature 自体を 400 で
  // 拒否することがある。その場合は外して 1 回だけ再試行する
  const body: Record<string, unknown> = {
    model: provider.model,
    messages: [
      { role: "system", content: request.system },
      ...conversation,
    ],
    max_tokens: request.maxTokens,
    ...samplingParams(),
    stream: false,
  };
  const post = (payload: Record<string, unknown>) =>
    fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify(payload),
    });
  let res: Response;
  try {
    res = await post(body);
    if (res.status === 400 || res.status === 422) {
      const raw = await res.clone().text().catch(() => "");
      const retryBody = fixRejectedChatParams(body, raw);
      if (retryBody) res = await post(retryBody);
    }
  } catch (e) {
    throw toNetworkError(e);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`プロバイダー ${formatProviderError(res.status, text.slice(0, 300))}`);
  const data = JSON.parse(text) as { choices?: Array<{ message?: { content?: unknown } }> };
  // content は配列形式で返ることがあるため必ず文字列へ正規化する
  const content = messageContentToString(data.choices?.[0]?.message?.content);
  if (!content.trim()) throw new Error("プロバイダーからの応答が空でした");
  return content;
}

interface AiEndpointResponse {
  type?: string;
  clientCall?: boolean;
  provider?: { baseUrl: string; model: string; apiKey: string };
  request?: {
    system: string;
    user: string;
    messages?: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens: number;
  };
  error?: string;
  code?: string;
}

async function postAiEndpoint(url: string, body: Record<string, unknown>): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw toNetworkError(e);
  }
}

/**
 * NDJSON ストリームを読み、ping 行を読み飛ばして最終行の JSON を返す。
 * /api/ai/chat のように生成中ハートビートを送るエンドポイント用。
 * 途中で接続が切れた場合もネットワーク失敗として日本語化する。
 */
async function readNdjsonResponse(res: Response): Promise<AiEndpointResponse> {
  if (!res.body) throw new Error(NETWORK_ERROR_MESSAGE);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalData: AiEndpointResponse | null = null;
  const consumeLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: AiEndpointResponse;
    try {
      parsed = JSON.parse(trimmed) as AiEndpointResponse;
    } catch {
      return;
    }
    if (parsed.type === "ping") return;
    finalData = parsed;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        consumeLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    }
  } catch (e) {
    throw toNetworkError(e);
  }
  buffer += decoder.decode();
  if (buffer.trim()) consumeLine(buffer);
  if (!finalData) throw new Error("AI からの応答を受信できませんでした。もう一度送ってください。");
  return finalData;
}

/** NDJSON のときだけストリームとして読み、それ以外は従来通りプレーン JSON として読む */
async function readEndpointResponse(res: Response): Promise<AiEndpointResponse> {
  const contentType = res.headers?.get("content-type") ?? "";
  if (contentType.includes("ndjson")) return readNdjsonResponse(res);
  return (await res.json()) as AiEndpointResponse;
}

function assertNoErrorLine(data: AiEndpointResponse): void {
  if (data?.type === "error") throw new Error(data.error ?? "AI 呼び出しに失敗しました");
}

export async function callAiEndpoint<T = unknown>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await postAiEndpoint(url, body);
  let data = await readEndpointResponse(res);
  assertNoErrorLine(data);
  if (data?.clientCall && data?.provider && data?.request) {
    const text = await callClientProvider(data.provider, data.request);
    const res2 = await postAiEndpoint(url, { ...body, clientText: text });
    data = await readEndpointResponse(res2);
    assertNoErrorLine(data);
    if (!res2.ok) throw new Error(data?.error ?? "AI 呼び出しに失敗しました");
    return data as T;
  }
  if (!res.ok) throw new Error(data?.error ?? "AI 呼び出しに失敗しました");
  return data as T;
}