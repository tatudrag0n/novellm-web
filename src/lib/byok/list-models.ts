import type { ProviderKind, ProviderProtocol } from "./types";
import {
  formatProviderError,
  normalizeProviderBaseUrl,
  providerHeaders,
  resolveProviderProtocol,
} from "./headers";

export interface ListModelsTarget {
  baseUrl: string;
  protocol: ProviderProtocol;
  kind: ProviderKind;
  apiKey: string;
}

export interface ModelOption {
  id: string;
  /** 表示名（プロバイダが返す場合のみ。id と同じなら省略） */
  label?: string;
}

export interface ListModelsResult {
  ok: boolean;
  message: string;
  models: ModelOption[];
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

interface RawModel {
  id?: unknown;
  name?: unknown;
  display_name?: unknown;
  architecture?: { output_modalities?: unknown } | null;
  output_modalities?: unknown;
}

function isGemini(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === "generativelanguage.googleapis.com";
  } catch {
    return false;
  }
}

/** 画像生成に使えそうなモデルか（画像プロバイダの一覧絞り込み用） */
function looksLikeImageModel(raw: RawModel, id: string): boolean {
  const modalities = raw.architecture?.output_modalities ?? raw.output_modalities;
  if (Array.isArray(modalities) && modalities.some((m) => m === "image")) return true;
  return /image|imagen|dall-e|flux|stable-diffusion|sdxl|midjourney/i.test(id);
}

/**
 * プロバイダーのモデル一覧レスポンスを解析する。
 * OpenAI 互換系・Anthropic とも `{ data: [{ id, name?/display_name? }] }` 形式。
 */
export function parseModelList(
  json: unknown,
  opts: { baseUrl: string; kind: ProviderKind },
): ModelOption[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const gemini = isGemini(opts.baseUrl);
  const seen = new Set<string>();
  const all: Array<{ option: ModelOption; image: boolean }> = [];
  for (const entry of data) {
    const raw = entry as RawModel;
    if (typeof raw?.id !== "string" || raw.id.trim() === "") continue;
    // Gemini の OpenAI 互換一覧は id が models/gemini-... 形式で返る場合がある。
    // 保存形式はプリセット（プレフィックスなし）に揃える
    const id = gemini ? raw.id.replace(/^models\//, "") : raw.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const label =
      typeof raw.display_name === "string" && raw.display_name !== id
        ? raw.display_name
        : typeof raw.name === "string" && raw.name !== id
          ? raw.name
          : undefined;
    all.push({ option: label ? { id, label } : { id }, image: looksLikeImageModel(raw, id) });
  }
  // 画像プロバイダでは画像系だけに絞る。1件も残らない場合は全件返す
  // （判定漏れで選べなくなる方が困るため）
  const picked =
    opts.kind === "image" && all.some((m) => m.image) ? all.filter((m) => m.image) : all;
  return picked
    .map((m) => m.option)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * プロバイダーから、このキーで使えるモデル一覧を取得する。
 * GET {base}/models（Anthropic は x-api-key + anthropic-version、limit=1000 で
 * ページング追随）。モデル一覧は無料エンドポイントで生成は行わない。
 */
export async function listModels(
  target: ListModelsTarget,
  timeoutMs = 20_000,
): Promise<ListModelsResult> {
  const base = normalizeProviderBaseUrl(target.baseUrl);
  // Mistral は保存済み protocol によらず Chat Completions 系として扱う
  const protocol = resolveProviderProtocol(base, target.protocol);
  const anthropic = protocol === "anthropic_messages";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const models: ModelOption[] = [];
    let afterId: string | null = null;
    // Anthropic は has_more / last_id でページングする（limit=1000 なら通常1回）
    for (let page = 0; page < 5; page++) {
      const url = anthropic
        ? `${base}/models?limit=1000${afterId ? `&after_id=${encodeURIComponent(afterId)}` : ""}`
        : `${base}/models`;
      const res = await fetch(url, {
        method: "GET",
        headers: anthropic
          ? {
              ...providerHeaders(base, target.apiKey, "x-api-key"),
              "anthropic-version": "2023-06-01",
            }
          : providerHeaders(base, target.apiKey),
        signal: controller.signal,
      });
      if (!res.ok) {
        const detail = await readError(res);
        return { ok: false, message: formatProviderError(res.status, detail), models: [] };
      }
      const json = (await res.json().catch(() => null)) as {
        has_more?: unknown;
        last_id?: unknown;
      } | null;
      models.push(...parseModelList(json, { baseUrl: base, kind: target.kind }));
      if (!anthropic || json?.has_more !== true || typeof json.last_id !== "string") break;
      afterId = json.last_id;
    }
    // ページ跨ぎの重複を除き、名前順に揃える
    const seen = new Set<string>();
    const unique = models
      .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
      .sort((a, b) => a.id.localeCompare(b.id));
    if (unique.length === 0) {
      return {
        ok: false,
        message: "モデル一覧が空でした。base URL と API キーを確認してください。",
        models: [],
      };
    }
    return { ok: true, message: `${unique.length} 件のモデルを取得しました`, models: unique };
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") {
      return { ok: false, message: "タイムアウトしました(20秒)", models: [] };
    }
    if (err instanceof TypeError) {
      // ブラウザ直接呼び出し（ローカル等）のネットワーク失敗・CORS 拒否
      return {
        ok: false,
        message: "通信に失敗しました。プロバイダーが起動しているか、base URL を確認してください。",
        models: [],
      };
    }
    return { ok: false, message: err.message, models: [] };
  } finally {
    clearTimeout(timer);
  }
}
