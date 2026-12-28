"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useState } from "react";
import {
  PROVIDER_PRESETS,
  findProviderPreset,
  type ProviderPreset,
} from "../../../config/providers";
import { isPrivateOrLocalBaseUrl } from "@/lib/byok/host";
import type { ProviderKind, ProviderProtocol, ProviderRecord } from "@/lib/byok/types";
import { fetchClientModels, testClientProvider } from "@/lib/ai/client-executor";
import type { ListModelsResult, ModelOption } from "@/lib/byok/list-models";
import { isClientCallProvider, isLocalProvider } from "@/lib/ai/client";

interface FormState {
  id: string | null;
  provider: string;
  label: string;
  baseUrl: string;
  model: string;
  protocol: ProviderProtocol;
  kind: ProviderKind;
  apiKey: string;
}

const DEFAULT_PRESET = PROVIDER_PRESETS[0];

const EMPTY_FORM: FormState = {
  id: null,
  provider: DEFAULT_PRESET.id,
  label: "",
  baseUrl: DEFAULT_PRESET.baseUrl,
  model: DEFAULT_PRESET.models[0] ?? "",
  protocol: DEFAULT_PRESET.protocol,
  kind: "text",
  apiKey: "",
};

const PROTOCOL_LABEL: Record<ProviderProtocol, string> = {
  openai_chat: "OpenAI Chat Completions",
  anthropic_messages: "Anthropic Messages",
  openai_responses: "OpenAI Responses",
  openai_images: "OpenAI Images",
  openrouter_images: "OpenRouter Images",
};

const TEXT_PROTOCOLS: ProviderProtocol[] = [
  "openai_chat",
  "anthropic_messages",
  "openai_responses",
];
const IMAGE_PROTOCOLS: ProviderProtocol[] = ["openai_images", "openrouter_images"];

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

interface TestResult {
  ok: boolean;
  message: string;
}

export function ProviderSettings({ initialProviders }: { initialProviders: ProviderRecord[] }) {
  const [providers, setProviders] = useState<ProviderRecord[]>(initialProviders);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [modelOptions, setModelOptions] = useState<ModelOption[] | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [modelsMessage, setModelsMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [modelFilter, setModelFilter] = useState("");

  const resetModels = (): void => {
    setModelOptions(null);
    setModelsMessage(null);
    setModelFilter("");
  };

  const patch = (p: Partial<FormState>): void =>
    setForm((f) => (f ? { ...f, ...p } : f));

  const refresh = async (): Promise<void> => {
    const res = await fetch("/api/byok/providers", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { providers: ProviderRecord[] };
    setProviders(data.providers);
  };

  const applyPreset = (preset: ProviderPreset): void => {
    setForm((f) => {
      const current = f ?? EMPTY_FORM;
      const autoLabel = current.label === "" || PROVIDER_PRESETS.some((p) => p.label === current.label);
      return {
        ...current,
        kind: preset.kind,
        provider: preset.id,
        label: autoLabel ? preset.label : current.label,
        baseUrl: preset.baseUrl,
        model: preset.models[0] ?? current.model,
        protocol: preset.protocol,
      };
    });
    setTestResult(null);
    resetModels();
  };

  // カスタム: base URL・モデル・キーを自由入力する OpenAI 互換エンドポイント。
  // 自前ルーターや LAN / Tailscale 内のサーバーを想定する
  const applyCustom = (): void => {
    setForm((f) => {
      const current = f ?? EMPTY_FORM;
      const autoLabel =
        current.label === "" || PROVIDER_PRESETS.some((p) => p.label === current.label);
      return {
        ...current,
        provider: "custom",
        label: autoLabel ? "" : current.label,
        baseUrl: "",
        model: "",
        protocol: current.kind === "image" ? "openai_images" : "openai_chat",
      };
    });
    setTestResult(null);
    resetModels();
  };

  const startEdit = (p: ProviderRecord): void => {
    setForm({
      id: p.id,
      provider: p.provider,
      label: p.label,
      baseUrl: p.baseUrl,
      model: p.model,
      protocol: p.protocol,
      kind: p.kind,
      apiKey: "",
    });
    setTestResult(null);
    setMessage(null);
    resetModels();
  };

  const save = async (): Promise<void> => {
    if (!form) return;
    if (form.label.trim() === "" || form.baseUrl.trim() === "" || form.model.trim() === "") {
      setMessage({ ok: false, text: "ラベル・base URL・モデルは必須です" });
      return;
    }
    if (!form.id && form.apiKey.trim() === "") {
      setMessage({ ok: false, text: "API キーを入力してください" });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/byok/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: form.id ?? undefined,
          provider: form.provider,
          label: form.label.trim(),
          baseUrl: form.baseUrl.trim(),
          model: form.model.trim(),
          protocol: form.protocol,
          kind: form.kind,
          apiKey: form.apiKey.trim() === "" ? undefined : form.apiKey.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "保存に失敗しました");
      await refresh();
      setMessage({ ok: true, text: "保存しました" });
      setForm(null);
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const test = async (target?: ProviderRecord): Promise<void> => {
    // 保存済みのローカル / プライベート向けはキーを画面へ戻さないため、
    // 編集フォームでキーを入力しての接続テストに誘導する
    if (target && isClientCallProvider(target.baseUrl)) {
      startEdit(target);
      setTestResult({
        ok: false,
        message:
          "ローカル / プライベートネットワーク向けは、API キーを入力して接続テストしてください",
      });
      return;
    }
    setBusy(true);
    setTestResult(null);
    try {
      const body = target
        ? { id: target.id }
        : form
          ? {
              id: form.id ?? undefined,
              baseUrl: form.baseUrl.trim(),
              model: form.model.trim(),
              protocol: form.protocol,
              apiKey: form.apiKey.trim() === "" ? undefined : form.apiKey.trim(),
            }
          : null;
      if (!body) return;
      const draft = "baseUrl" in body ? body : null;
      if (draft && typeof draft.baseUrl === "string" && (isClientCallProvider(draft.baseUrl) || isLocalProvider(draft.baseUrl))) {
  const data = await testClientProvider(
    draft.baseUrl,
    draft.model,
    draft.apiKey ?? "",
  );
  setTestResult(data);
  return;
}
const res = await fetch("/api/byok/test", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const data = (await res.json()) as TestResult;
setTestResult(data);
    } catch (e) {
      setTestResult({ ok: false, message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const fetchModels = async (): Promise<void> => {
    if (!form) return;
    setModelsBusy(true);
    setModelsMessage(null);
    try {
      let data: ListModelsResult;
      if (isClientCallProvider(form.baseUrl) || isLocalProvider(form.baseUrl)) {
        // ローカル等はサーバーから届かないためブラウザから直接取得する
        data = await fetchClientModels(form.baseUrl.trim(), form.kind, form.apiKey.trim());
      } else {
        const res = await fetch("/api/byok/models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: form.id ?? undefined,
            baseUrl: form.baseUrl.trim(),
            protocol: form.protocol,
            kind: form.kind,
            apiKey: form.apiKey.trim() === "" ? undefined : form.apiKey.trim(),
          }),
        });
        data = (await res.json()) as ListModelsResult;
      }
      if (data.ok) {
        setModelOptions(data.models);
        setModelFilter("");
        setModelsMessage({ ok: true, text: data.message });
      } else {
        setModelOptions(null);
        setModelsMessage({ ok: false, text: data.message });
      }
    } catch (e) {
      setModelOptions(null);
      setModelsMessage({ ok: false, text: (e as Error).message });
    } finally {
      setModelsBusy(false);
    }
  };

  const remove = async (p: ProviderRecord): Promise<void> => {
    if (!(await askConfirm(`「${p.label}」を削除しますか?(保存された API キーも削除されます)`, "削除する"))) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/byok/providers/${p.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      await refresh();
      if (form?.id === p.id) setForm(null);
      setMessage({ ok: true, text: "削除しました" });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <section>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">登録済みプロバイダー</h2>
            <p className="mt-0.5 text-[11px] text-neutral-500">
              API キーは暗号化して保存され、画面にはマスク表示のみ出ます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setTestResult(null);
              setMessage(null);
              resetModels();
            }}
            className="shrink-0 bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            + プロバイダーを追加
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {providers.map((p) => (
            <div
              key={p.id}
              className="border border-neutral-800 bg-neutral-900/50 p-4 transition-colors hover:border-neutral-700"
            >
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold">{p.label}</span>
                <span className="shrink-0 bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                  {p.provider}
                </span>
                {p.kind === "image" && (
                  <span className="shrink-0 bg-sky-950 px-1.5 py-0.5 text-[9px] text-sky-300">
                    画像
                  </span>
                )}
                <span className="shrink-0 bg-neutral-800/70 px-1.5 py-0.5 text-[9px] text-neutral-400">
                  {PROTOCOL_LABEL[p.protocol]}
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  {p.kind === "text" && (
                    <button
                      type="button"
                      onClick={() => void test(p)}
                      disabled={busy}
                      className="bg-neutral-800 px-2.5 py-2 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
                    >
                      接続テスト
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="bg-neutral-800 px-2.5 py-2 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(p)}
                    className="px-2 py-2 text-[10px] text-red-400 transition-colors hover:bg-red-950/40"
                  >
                    削除
                  </button>
                </span>
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500">
                <span className="bg-neutral-800/80 px-1.5 py-0.5 text-[10px] text-neutral-300">
                  {p.model}
                </span>
                <span className="min-w-0 truncate">{p.baseUrl}</span>
              </p>
              <p className="text-[11px] text-neutral-500">API キー: {p.keyMask}</p>
            </div>
          ))}
          {providers.length === 0 && (
            <div className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-8 text-center">
              <p className="text-xs text-neutral-400">まだプロバイダーがありません。</p>
              <p className="mt-1 text-[11px] text-neutral-500">
                「プロバイダーを追加」からプリセットかカスタムを選び、API キーを登録してください。
              </p>
            </div>
          )}
        </div>
      </section>

      {form && (
        <section className="border border-neutral-700 bg-neutral-900 p-4 shadow-lg shadow-black/30">
          <h3 className="text-xs font-semibold text-neutral-300">
            {form.id ? "プロバイダーを編集" : "プロバイダーを追加"}
          </h3>

          {!form.id && (
            <div className="mt-2">
              <p className="text-[10px] text-neutral-500">プリセットから選ぶと各項目が入力されます</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PROVIDER_PRESETS.filter((preset) => preset.kind === form.kind).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => applyPreset(preset)}
                    className={
                      form.provider === preset.id
                        ? " border border-emerald-500 bg-emerald-950/60 px-3 py-1 text-xs text-emerald-300"
                        : " border border-neutral-700 bg-neutral-800 px-3 py-1 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:bg-emerald-950 hover:text-emerald-300"
                    }
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  title="OpenAI 互換の base URL・モデル・API キーを自由入力。自前ルーターや LAN / Tailscale 内のサーバー用"
                  onClick={applyCustom}
                  className={
                    form.provider === "custom"
                      ? " border border-emerald-500 bg-emerald-950/60 px-3 py-1 text-xs text-emerald-300"
                      : " border border-neutral-700 bg-neutral-800 px-3 py-1 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:bg-emerald-950 hover:text-emerald-300"
                  }
                >
                  カスタム
                </button>
              </div>
              {form.provider === "custom" && (
                <p className="mt-1.5 text-[10px] leading-relaxed text-neutral-500">
                  OpenAI 互換エンドポイントを自由入力できます。複数登録して用途ごとに切り替えられます。
                </p>
              )}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
            <label className="col-span-2 space-y-0.5">
              <span className="text-neutral-500">用途</span>
              <select
                value={form.kind}
                onChange={(e) => {
                  const kind = e.target.value as ProviderKind;
                  patch({
                    kind,
                    protocol: kind === "image" ? "openai_images" : "openai_chat",
                  });
                }}
                className={inputClass}
              >
                <option value="text">テキスト(AI 校正・生成)</option>
                <option value="image">画像生成(表紙・キャラクター)</option>
              </select>
            </label>
            {form.kind === "image" && (
              <p className="col-span-2 text-[10px] leading-relaxed text-neutral-500">
                画像生成は「OpenAI Images」(/images/generations)または「OpenRouter
                Images」(/images)を選べます。OpenRouter なら 1
                キーで複数の画像モデルを利用できます。
              </p>
            )}
            <label className="space-y-0.5">
              <span className="text-neutral-500">ラベル</span>
              <input
                value={form.label}
                onChange={(e) => patch({ label: e.target.value })}
                placeholder={form.provider === "custom" ? "例: 自前ルーター" : "例: OpenCode Go"}
                className={inputClass}
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-neutral-500">プロトコル</span>
              <select
                value={form.protocol}
                onChange={(e) => patch({ protocol: e.target.value as ProviderProtocol })}
                className={inputClass}
              >
                {(form.kind === "image" ? IMAGE_PROTOCOLS : TEXT_PROTOCOLS).map((p) => (
                  <option key={p} value={p}>
                    {PROTOCOL_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 space-y-0.5">
              <span className="text-neutral-500">base URL</span>
              <input
                value={form.baseUrl}
                onChange={(e) => {
                  const baseUrl = e.target.value;
                  // プリセットと一致しない URL はカスタムとして扱う
                  patch({
                    baseUrl,
                    provider: findProviderPreset(baseUrl)?.id ?? "custom",
                  });
                }}
                placeholder="https://example.com/v1 または http://192.168.1.10:8787/v1"
                className={inputClass}
              />
              {isPrivateOrLocalBaseUrl(form.baseUrl) && (
                <span className="block text-[10px] leading-relaxed text-neutral-500">
                  ローカル / プライベートネットワークのため、ブラウザから直接接続します。端末が同じネットワーク（LAN・Tailscale
                  等）に接続され、エンドポイント側で CORS が許可されている必要があります。https
                  のページから http への接続はブラウザに遮断される場合があります。
                </span>
              )}
            </label>
            <div className="col-span-2 space-y-0.5">
              <span className="flex items-center justify-between">
                <span className="text-neutral-500">モデル</span>
                <button
                  type="button"
                  onClick={() => void fetchModels()}
                  disabled={modelsBusy || (form.apiKey === "" && !form.id)}
                  className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
                >
                  {modelsBusy ? "取得中…" : "モデル一覧を取得"}
                </button>
              </span>
              <input
                value={form.model}
                onChange={(e) => patch({ model: e.target.value })}
                placeholder="例: deepseek-v4.1-flash"
                className={inputClass}
              />
              {modelsMessage && (
                <p
                  className={`px-2.5 py-2 text-[11px] ${
                    modelsMessage.ok
                      ? "bg-emerald-950/40 text-emerald-400"
                      : "bg-red-950/30 text-red-400"
                  }`}
                >
                  {modelsMessage.ok ? "✓ " : "✗ "}
                  {modelsMessage.text}
                </p>
              )}
              {modelOptions && (
                <div className="border border-neutral-800 bg-neutral-950/60">
                  <input
                    value={modelFilter}
                    onChange={(e) => setModelFilter(e.target.value)}
                    placeholder="モデル名で絞り込み"
                    className={`${inputClass} border-0 border-b border-neutral-800`}
                  />
                  <div className="max-h-48 overflow-y-auto">
                    {modelOptions
                      .filter(
                        (m) =>
                          modelFilter.trim() === "" ||
                          m.id.toLowerCase().includes(modelFilter.trim().toLowerCase()) ||
                          (m.label ?? "")
                            .toLowerCase()
                            .includes(modelFilter.trim().toLowerCase()),
                      )
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => patch({ model: m.id })}
                          className={`block w-full px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-neutral-800 ${
                            form.model === m.id ? "bg-emerald-950/60 text-emerald-300" : "text-neutral-300"
                          }`}
                        >
                          {m.id}
                          {m.label && <span className="ml-2 text-neutral-500">{m.label}</span>}
                        </button>
                      ))}
                  </div>
                  <p className="border-t border-neutral-800 px-2.5 py-1.5 text-[10px] text-neutral-500">
                    一覧から選ぶか、上の欄に直接入力できます。選んだだけでは保存されません。
                  </p>
                </div>
              )}
            </div>
            <label className="col-span-2 space-y-0.5">
              <span className="text-neutral-500">
                API キー(暗号化して保存)
                {form.id ? " — 変更しない場合は空欄" : ""}
              </span>
              <input
                type="password"
                value={form.apiKey}
                onChange={(e) => patch({ apiKey: e.target.value })}
                placeholder={form.id ? "••••••(変更時のみ入力)" : "API キーを入力"}
                className={inputClass}
                autoComplete="off"
              />
            </label>
          </div>

          {testResult && (
            <p
              className={`mt-2 px-2.5 py-2 text-[11px] ${
                testResult.ok ? "bg-emerald-950/40 text-emerald-400" : "bg-red-950/30 text-red-400"
              }`}
            >
              {testResult.ok ? "✓ " : "✗ "}
              {testResult.message}
            </p>
          )}
          {message && (
            <p className={`mt-2 text-[11px] ${message.ok ? "text-emerald-400" : "text-red-400"}`}>
              {message.text}
            </p>
          )}

          <div className="mt-3 flex justify-end gap-2 text-xs">
            {form.kind === "text" && (
              <button
                type="button"
                onClick={() => void test()}
                disabled={busy || (form.apiKey === "" && !form.id)}
                className="bg-neutral-800 px-3 py-1.5 text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
              >
                接続テスト
              </button>
            )}
            <button
              type="button"
              onClick={() => setForm(null)}
              className="px-3 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="bg-emerald-600 px-4 py-1.5 font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
            >
              {busy ? "処理中…" : "保存"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
