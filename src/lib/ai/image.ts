import { providerHeaders } from "@/lib/byok/headers";
import type { ProviderWithKey } from "@/lib/byok/types";

export interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: string;
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * OpenAI 互換の画像生成 API(`/images/generations`)を呼ぶ。
 * `response_format` 非対応のモデル(gpt-image-1 など)にも対応する。
 */
export async function callImageProvider(
  provider: ProviderWithKey,
  prompt: string,
  size: string,
  timeoutMs = 120_000,
): Promise<GeneratedImage> {
  const base = provider.baseUrl.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const request = (withFormat: boolean) =>
    fetch(`${base}/images/generations`, {
      method: "POST",
      headers: providerHeaders(base, provider.apiKey),
      body: JSON.stringify({
        model: provider.model,
        prompt,
        n: 1,
        size,
        ...(withFormat ? { response_format: "b64_json" } : {}),
      }),
      signal: controller.signal,
    });

  try {
    let res = await request(true);
    if (res.status === 400) {
      const raw = await res.clone().text().catch(() => "");
      if (/response_format/i.test(raw)) {
        res = await request(false);
      }
    }
    const raw = await res.text();
    type ImageResponse = {
      data?: Array<{ b64_json?: string; url?: string; mime_type?: string }>;
      error?: { message?: string };
    };
    let data: ImageResponse | null = null;
    try {
      data = JSON.parse(raw) as ImageResponse;
    } catch {
      data = null;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${data?.error?.message ?? raw.slice(0, 300)}`);
    }
    const item = data?.data?.[0];
    if (item?.b64_json) {
      return { bytes: base64ToBytes(item.b64_json), mimeType: item.mime_type ?? "image/png" };
    }
    if (item?.url) {
      const imageRes = await fetch(item.url);
      if (!imageRes.ok) throw new Error(`画像の取得に失敗しました(HTTP ${imageRes.status})`);
      return {
        bytes: new Uint8Array(await imageRes.arrayBuffer()),
        mimeType: imageRes.headers.get("content-type") ?? "image/png",
      };
    }
    throw new Error("画像データが空でした");
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") throw new Error("画像生成がタイムアウトしました");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
