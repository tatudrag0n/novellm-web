"use client";

import { messageContentToString } from "./content";

export async function testSarashinaClient(
  baseUrl: string,
  model: string,
  apiKey: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const base = baseUrl.replace(/\/+$/, "");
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
      return { ok: false, message: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true, message: "接続に成功しました" };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
export async function callSarashinaClient(
  provider: { baseUrl: string; model: string; apiKey: string },
  request: {
    system: string;
    user: string;
    messages?: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens: number;
  },
): Promise<string> {
  const base = provider.baseUrl.replace(/\/+$/, "");
  const conversation =
    request.messages && request.messages.length > 0
      ? request.messages
      : [{ role: "user" as const, content: request.user }];
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({
      model: provider.model,
      messages: [
        { role: "system", content: request.system },
        ...conversation,
      ],
      max_tokens: request.maxTokens,
      temperature: 0.2,
      stream: false,
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sarashina HTTP ${res.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text) as { choices?: Array<{ message?: { content?: unknown } }> };
  // content は配列形式で返ることがあるため必ず文字列へ正規化する
  const content = messageContentToString(data.choices?.[0]?.message?.content);
  if (!content.trim()) throw new Error("Sarashina からの応答が空でした");
  return content;
}

interface AiEndpointResponse {
  clientCall?: boolean;
  provider?: { baseUrl: string; model: string; apiKey: string };
  request?: {
    system: string;
    user: string;
    messages?: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens: number;
  };
  error?: string;
}

export async function callAiEndpoint<T = unknown>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = (await res.json()) as AiEndpointResponse;
  if (data?.clientCall && data?.provider && data?.request) {
    const text = await callSarashinaClient(data.provider, data.request);
    const res2 = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, clientText: text }),
    });
    data = (await res2.json()) as typeof data;
    if (!res2.ok) throw new Error(data?.error ?? "AI 呼び出しに失敗しました");
    return data as T;
  }
  if (!res.ok) throw new Error(data?.error ?? "AI 呼び出しに失敗しました");
  return data as T;
}