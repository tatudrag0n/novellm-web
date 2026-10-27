import { providerHeaders } from "@/lib/byok/headers";
import type { ProviderWithKey } from "@/lib/byok/types";

export interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: string;
  usage?: { costUsd?: number };
}

type ImageResponse = {
  data?: Array<{
    b64_json?: string;
    url?: string;
    mime_type?: string;
    media_type?: string;
  }>;
  usage?: { cost?: number };
  error?: { message?: string };
};

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function parseImageResponse(res: Response): Promise<GeneratedImage> {
  const raw = await res.text();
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
    return {
      bytes: base64ToBytes(item.b64_json),
      mimeType: item.mime_type ?? item.media_type ?? "image/png",
      usage: { costUsd: data?.usage?.cost },
    };
  }
  if (item?.url) {
    const imageRes = await fetch(item.url);
    if (!imageRes.ok) throw new Error(`画像の取得に失敗しました(HTTP ${imageRes.status})`);
    return {
      bytes: new Uint8Array(await imageRes.arrayBuffer()),
      mimeType: imageRes.headers.get("content-type") ?? "image/png",
      usage: { costUsd: data?.usage?.cost },
    };
  }
  throw new Error("画像データが空でした");
}

/**
 * 画像生成 API を呼ぶ。
 * - openrouter_images … OpenRouter の Image API(POST /images)
 * - それ以外(openai_images など) … OpenAI 互換の POST /images/generations
 */
export async function callImageProvider(
  provider: ProviderWithKey,
  prompt: string,
  size: string,
  timeoutMs = 180_000,
): Promise<GeneratedImage> {
  const base = provider.baseUrl.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider.protocol === "openrouter_images") {
      const aspect = size === "1024x1536" ? "2:3" : "1:1";
      const request = (extra: Record<string, unknown>) =>
        fetch(`${base}/images`, {
          method: "POST",
          headers: providerHeaders(base, provider.apiKey),
          body: JSON.stringify({
            model: provider.model,
            prompt,
            n: 1,
            ...extra,
          }),
          signal: controller.signal,
        });

      let res = await request({ aspect_ratio: aspect });
      if (res.status === 400) {
        const raw = await res.clone().text().catch(() => "");
        if (/aspect_ratio|size|resolution/i.test(raw)) {
          // アスペクト比非対応のモデルはピクセル指定で再試行
          res = await request({ size });
        }
      }
      return await parseImageResponse(res);
    }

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

    let res = await request(true);
    if (res.status === 400) {
      const raw = await res.clone().text().catch(() => "");
      if (/response_format/i.test(raw)) {
        res = await request(false);
      }
    }
    return await parseImageResponse(res);
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") throw new Error("画像生成がタイムアウトしました");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
