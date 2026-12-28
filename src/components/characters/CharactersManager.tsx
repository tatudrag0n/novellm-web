"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useCallback, useMemo, useState } from "react";
import type { CharacterRow } from "@/lib/characters/types";
import type { WorkImageRow } from "@/lib/images/store";
import { useAutosave } from "@/lib/hooks/use-autosave";

interface FormState {
  id: string | null;
  name: string;
  kana: string;
  aliases: string;
  color: string;
  role: string;
  age: string;
  appearance: string;
  personality: string;
  background: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  id: null,
  name: "",
  kana: "",
  aliases: "",
  color: "#10b981",
  role: "",
  age: "",
  appearance: "",
  personality: "",
  background: "",
  notes: "",
};

const inputClass =
  "w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs outline-none transition-colors focus:border-emerald-600";

function toForm(c: CharacterRow): FormState {
  return {
    id: c.id,
    name: c.name,
    kana: c.kana,
    aliases: c.aliases.join(", "),
    color: c.color ?? "#10b981",
    role: c.role,
    age: c.age,
    appearance: c.appearance,
    personality: c.personality,
    background: c.background,
    notes: c.notes,
  };
}

/** 保存 API へ渡す形に整える */
function toPayload(state: FormState) {
  return {
    name: state.name.trim(),
    kana: state.kana.trim(),
    aliases: state.aliases
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s !== ""),
    color: state.color,
    role: state.role.trim(),
    age: state.age.trim(),
    appearance: state.appearance,
    personality: state.personality,
    background: state.background,
    notes: state.notes,
  };
}

export function CharactersManager({
  workId,
  initialCharacters,
  initialImages,
  imageEnabled,
}: {
  workId: string;
  initialCharacters: CharacterRow[];
  initialImages: WorkImageRow[];
  imageEnabled: boolean;
}) {
  const [characters, setCharacters] = useState<CharacterRow[]>(initialCharacters);
  const [images, setImages] = useState<WorkImageRow[]>(initialImages);
  const [form, setForm] = useState<FormState | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const patch = (p: Partial<FormState>): void =>
    setForm((f) => (f ? { ...f, ...p } : f));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === "") return characters;
    return characters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.kana.toLowerCase().includes(q) ||
        c.aliases.some((a) => a.toLowerCase().includes(q)),
    );
  }, [characters, query]);

  /** 既存の保存処理。自動保存と手動保存の両方から使う */
  const persist = useCallback(
    async (state: FormState, keepalive = false): Promise<CharacterRow> => {
      const res = await fetch(
        state.id ? `/api/characters/${state.id}` : `/api/works/${workId}/characters`,
        {
          method: state.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toPayload(state)),
          keepalive,
        },
      );
      const data = (await res.json()) as { character?: CharacterRow; error?: string };
      if (!res.ok || !data.character) throw new Error(data.error ?? "保存に失敗しました");
      return data.character;
    },
    [workId],
  );

  const mergeCharacter = useCallback((character: CharacterRow): void => {
    setCharacters((cs) => {
      const others = cs.filter((c) => c.id !== character.id);
      return [...others, character].sort((a, b) => a.name.localeCompare(b.name, "ja"));
    });
  }, []);

  // 既存の人物は入力が止まって 1.5 秒後に自動保存する(新規作成中は手動保存のまま)
  const autosave = useAutosave<FormState | null>({
    value: form,
    enabled: form !== null && form.id !== null && form.name.trim() !== "",
    itemId: form?.id ?? null,
    save: async (state, { keepalive }) => {
      if (!state?.id) return;
      const saved = await persist(state, keepalive);
      mergeCharacter(saved);
    },
  });

  const save = async (): Promise<void> => {
    if (!form) return;
    if (form.name.trim() === "") {
      setError("名前を入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await persist(form);
      mergeCharacter(saved);
      if (form.id) {
        // 既存の人物は「保存しました」を見せるため開いたままにする
        const next = toForm(saved);
        autosave.markSaved(next);
        setForm(next);
      } else {
        // 新規作成は従来どおり閉じる
        autosave.markSaved();
        setForm(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: CharacterRow): Promise<void> => {
    if (!(await askConfirm(`人物「${c.name}」を削除しますか?`, "削除する"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/characters/${c.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setCharacters((cs) => cs.filter((x) => x.id !== c.id));
      if (form?.id === c.id) setForm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const characterImage = form?.id
    ? (images.find((i) => i.kind === "character" && i.characterId === form.id) ?? null)
    : null;

  const generateImage = async (characterId: string): Promise<void> => {
    setImageBusy(true);
    setImageError(null);
    try {
      const res = await fetch("/api/ai/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, kind: "character", characterId }),
      });
      const data = (await res.json()) as { image?: WorkImageRow; error?: string };
      if (!res.ok || !data.image) throw new Error(data.error ?? "画像を生成できませんでした");
      const image = data.image;
      setImages((prev) => [
        image,
        ...prev.filter((i) => !(i.kind === "character" && i.characterId === characterId)),
      ]);
    } catch (e) {
      setImageError((e as Error).message);
    } finally {
      setImageBusy(false);
    }
  };

  const removeImage = async (image: WorkImageRow): Promise<void> => {
    if (!(await askConfirm("この画像を削除しますか?", "削除する"))) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const res = await fetch(`/api/images/${image.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setImages((prev) => prev.filter((i) => i.id !== image.id));
    } catch (e) {
      setImageError((e as Error).message);
    } finally {
      setImageBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <section>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">人物一覧</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            {characters.length} 人
          </span>
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setError(null);
            }}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            + 人物を追加
          </button>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="名前・かな・別名で検索"
          className={`${inputClass} mt-3`}
        />
        <ul className="mt-3 space-y-2">
          {filtered.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  setForm(toForm(c));
                  setError(null);
                }}
                className="w-full border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-left transition-colors hover:border-emerald-700 hover:bg-neutral-800/70"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 border border-black/30"
                    style={{ backgroundColor: c.color ?? "#10b981" }}
                  />
                  <span className="truncate text-sm font-semibold">{c.name}</span>
                  {c.kana && <span className="truncate text-[11px] text-neutral-500">{c.kana}</span>}
                  {c.role && (
                    <span className="ml-auto shrink-0 bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                      {c.role}
                    </span>
                  )}
                </div>
                {c.aliases.length > 0 && (
                  <p className="mt-1 text-[11px] text-neutral-500">
                    別名: {c.aliases.join(" / ")}
                  </p>
                )}
                {c.personality && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-neutral-500">{c.personality}</p>
                )}
              </button>
              <div className="mt-1 flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setForm(toForm(c));
                    setError(null);
                  }}
                  className="px-2 py-2 text-[10px] text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
                >
                  編集
                </button>
                <button
                  type="button"
                  onClick={() => void remove(c)}
                  className="px-2 py-2 text-[10px] text-red-400 transition-colors hover:bg-red-950/40"
                >
                  削除
                </button>
              </div>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-10 text-center text-xs text-neutral-500">
              {characters.length === 0
                ? "人物がまだ登録されていません。"
                : "検索に一致する人物がありません。"}
            </li>
          )}
        </ul>
      </section>

      {form && (
        <section className="h-fit border border-neutral-700 bg-neutral-900 p-4 shadow-lg shadow-black/30">
          <h3 className="text-xs font-semibold text-neutral-300">
            {form.id ? "人物を編集" : "人物を追加"}
          </h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <label className="block space-y-0.5">
              <span className="text-neutral-500">名前 *</span>
              <input
                value={form.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="例: 星野 澪"
                className={inputClass}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-neutral-500">かな</span>
                <input
                  value={form.kana}
                  onChange={(e) => patch({ kana: e.target.value })}
                  placeholder="ほしの みお"
                  className={inputClass}
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-neutral-500">役割</span>
                <input
                  value={form.role}
                  onChange={(e) => patch({ role: e.target.value })}
                  placeholder="主人公 / 相棒 など"
                  className={inputClass}
                />
              </label>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <label className="block space-y-0.5">
                <span className="text-neutral-500">別名(カンマ区切り)</span>
                <input
                  value={form.aliases}
                  onChange={(e) => patch({ aliases: e.target.value })}
                  placeholder="ミオ, 星野先輩"
                  className={inputClass}
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-neutral-500">色</span>
                <input
                  type="color"
                  value={form.color}
                  onChange={(e) => patch({ color: e.target.value })}
                  className="mt-1 h-[30px] w-12 cursor-pointer border border-neutral-700 bg-neutral-800"
                />
              </label>
            </div>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">年齢・年代</span>
              <input
                value={form.age}
                onChange={(e) => patch({ age: e.target.value })}
                placeholder="17歳 / 20代前半 など"
                className={inputClass}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">外見</span>
              <textarea
                value={form.appearance}
                onChange={(e) => patch({ appearance: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">性格</span>
              <textarea
                value={form.personality}
                onChange={(e) => patch({ personality: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">背景・来歴</span>
              <textarea
                value={form.background}
                onChange={(e) => patch({ background: e.target.value })}
                rows={3}
                className={`${inputClass} resize-none`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-neutral-500">メモ</span>
              <textarea
                value={form.notes}
                onChange={(e) => patch({ notes: e.target.value })}
                rows={2}
                className={`${inputClass} resize-none`}
              />
            </label>
            {form.id && (
              <div className="border-t border-neutral-800 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">キャラクター画像</span>
                  {imageEnabled && (
                    <button
                      type="button"
                      onClick={() => void generateImage(form.id as string)}
                      disabled={imageBusy}
                      className="bg-emerald-700 px-2 py-2 text-[10px] text-white transition-colors hover:bg-emerald-600 disabled:bg-neutral-800 disabled:text-neutral-500"
                    >
                      {imageBusy ? "生成中…" : characterImage ? "作り直す" : "AIで生成"}
                    </button>
                  )}
                </div>
                {!imageEnabled ? (
                  <p className="mt-1 text-[10px] text-neutral-500">
                    画像生成は Heavy プラン以上で利用できます。
                  </p>
                ) : characterImage ? (
                  <div className="mt-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={characterImage.url}
                      alt={form.name}
                      className="w-full border border-neutral-800"
                    />
                    <button
                      type="button"
                      onClick={() => void removeImage(characterImage)}
                      disabled={imageBusy}
                      className="mt-1 px-2 py-2 text-[10px] text-red-400 transition-colors hover:bg-red-950/40 disabled:text-neutral-500"
                    >
                      画像を削除
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex h-28 items-center justify-center border border-dashed border-neutral-700 text-[10px] text-neutral-500">
                    まだ画像がありません
                  </div>
                )}
                {imageError && <p className="mt-1 text-[10px] text-red-400">{imageError}</p>}
              </div>
            )}
          </div>
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
          <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <p className="mr-auto text-[10px] text-neutral-500" aria-live="polite">
              {autosave.label}
            </p>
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
              {busy ? "保存中…" : "保存"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
