"use client";

import Link from "next/link";
import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiPanel } from "@/components/ai/AiPanel";
import { FormatToolbar, NovelEditor, useNovelEditor } from "@/components/editor/NovelEditor";
import { countChars } from "@/lib/docText";
import { hasFeature, type PlanId } from "@/lib/billing/plans";
import { docJsonToKakuyomu, docJsonToMarkdown, docJsonToNarou, docJsonToPlain } from "@/lib/works/export";
import { DistributePanel } from "@/components/works/DistributePanel";
import type { DocState, RevisionRow, UnitRow, WorkRow } from "@/lib/works/types";

type SaveStatus = "saved" | "dirty" | "saving" | "error";

const KIND_LABEL: Record<UnitRow["kind"], string> = {
  volume: "巻",
  chapter: "章",
  episode: "話",
  scene: "シーン",
};

const STATUS_LABEL: Record<SaveStatus, string> = {
  saved: "保存済み",
  dirty: "未保存",
  saving: "保存中…",
  error: "保存失敗",
};

function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function WorkEditor({
  work,
  initialUnits,
  initialDoc,
  plan,
  initialDistributeDocId,
}: {
  work: WorkRow;
  initialUnits: UnitRow[];
  initialDoc: DocState | null;
  plan: PlanId;
  /** 設定集から「本文として振り分け」で来たときの資料 ID。振り分けパネルを自動で開く */
  initialDistributeDocId?: string | null;
}) {
  const firstUnitId = initialUnits[0]?.id ?? null;
  const [units, setUnits] = useState<UnitRow[]>(initialUnits);
  const [activeId, setActiveId] = useState<string | null>(firstUnitId);
  const [docJson, setDocJson] = useState<string | null>(initialDoc?.docJson ?? null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [charCount, setCharCount] = useState(initialDoc?.charCount ?? 0);
  const [message, setMessage] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [revisions, setRevisions] = useState<RevisionRow[] | null>(null);
  const [distributeOpen, setDistributeOpen] = useState(Boolean(initialDistributeDocId));

  /** 振り分けで話を作成したあとに一覧を取り直す */
  const reloadUnits = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`/api/works/${work.id}/units`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { units?: UnitRow[] };
      if (data.units) setUnits(data.units);
    } catch {
      // 一覧の再取得に失敗しても編集は続けられるため無視する
    }
  }, [work.id]);
  const [aiOpen, setAiOpen] = useState(false);

  const editorRef = useRef<Editor | null>(null);
  const dirtyRef = useRef(false);
  const lastSavedRef = useRef<string | null>(initialDoc?.docJson ?? null);
  const docJsonRef = useRef<string | null>(initialDoc?.docJson ?? null);
  const activeIdRef = useRef<string | null>(activeId);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const charTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 最初の話はサーバー側で本文を渡しているので、初回の取得を省く
  const skipFetchRef = useRef<string | null>(firstUnitId);

  const save = useCallback(async (reason: "auto" | "manual", keepalive = false): Promise<void> => {
    const unitId = activeIdRef.current;
    if (!unitId) return;
    // 保存時にだけ本文全体をシリアライズする
    const current = editorRef.current;
    const json = current ? JSON.stringify(current.getJSON()) : docJsonRef.current;
    if (!json) return;
    if (reason === "auto" && (!dirtyRef.current || json === lastSavedRef.current)) {
      dirtyRef.current = false;
      setSaveStatus("saved");
      return;
    }
    setSaveStatus("saving");
    try {
      const res = await fetch(`/api/units/${unitId}/doc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docJson: json, reason }),
        keepalive,
      });
      const data = (await res.json()) as { doc?: DocState; error?: string };
      if (!res.ok || !data.doc) throw new Error(data.error ?? "保存に失敗しました");
      lastSavedRef.current = json;
      setSaveStatus(dirtyRef.current ? "dirty" : "saved");
      setUnits((us) =>
        us.map((u) =>
          u.id === unitId ? { ...u, charCount: data.doc!.charCount, docExists: true } : u,
        ),
      );
      setMessage(null);
    } catch (e) {
      setSaveStatus("error");
      setMessage((e as Error).message);
    }
  }, []);

  const onUpdate = useCallback(
    (editor: Editor): void => {
      editorRef.current = editor;
      dirtyRef.current = true;
      setSaveStatus("dirty");
      // 文字数は 400ms に 1 回だけ数える(1 文字ごとの再描画を避ける)
      if (!charTimerRef.current) {
        charTimerRef.current = setTimeout(() => {
          charTimerRef.current = null;
          const current = editorRef.current;
          if (current) setCharCount(countChars(current.getText()));
        }, 400);
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void save("auto");
      }, 2000);
    },
    [save],
  );

  const editor = useNovelEditor(docJson, onUpdate);

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    docJsonRef.current = docJson;
  }, [docJson]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (charTimerRef.current) clearTimeout(charTimerRef.current);
    };
  }, []);

  // タブ非表示・ページ離脱時は保留中の本文を即時保存する(keepalive 付き)
  useEffect(() => {
    const flush = (): void => {
      if (!dirtyRef.current) return;
      void save("auto", true);
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [save]);

  useEffect(() => {
    activeIdRef.current = activeId;
    if (!activeId) return;
    // 初回はサーバー側で渡した本文をそのまま使う(StrictMode の二重実行でも取りこぼさない)
    if (skipFetchRef.current === activeId) return;
    skipFetchRef.current = null;
    let cancelled = false;
    void (async () => {
      setDocJson(null);
      setMessage(null);
      try {
        const res = await fetch(`/api/units/${activeId}/doc`, { cache: "no-store" });
        const data = (await res.json()) as { doc?: DocState | null; error?: string };
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error ?? "本文の取得に失敗しました");
        const next = data.doc?.docJson ?? null;
        setDocJson(next);
        docJsonRef.current = next;
        lastSavedRef.current = next;
        dirtyRef.current = false;
        setCharCount(data.doc?.charCount ?? 0);
        setSaveStatus("saved");
      } catch (e) {
        if (!cancelled) setMessage((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const selectUnit = async (id: string): Promise<void> => {
    if (id === activeId) return;
    if (dirtyRef.current) await save("auto");
    setActiveId(id);
  };

  const addUnit = async (): Promise<void> => {
    const title = newTitle.trim();
    if (title === "") return;
    try {
      const res = await fetch(`/api/works/${work.id}/units`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "episode", title }),
      });
      const data = (await res.json()) as { unit?: UnitRow; error?: string };
      if (!res.ok || !data.unit) throw new Error(data.error ?? "追加に失敗しました");
      setUnits((us) => [...us, data.unit as UnitRow]);
      setNewTitle("");
      await selectUnit(data.unit.id);
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const renameUnit = async (unit: UnitRow): Promise<void> => {
    const title = prompt("話のタイトル", unit.title);
    if (title === null) return;
    try {
      const res = await fetch(`/api/units/${unit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "変更に失敗しました");
      }
      setUnits((us) => us.map((u) => (u.id === unit.id ? { ...u, title } : u)));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const removeUnit = async (unit: UnitRow): Promise<void> => {
    if (!confirm(`「${unit.title || KIND_LABEL[unit.kind]}」を削除しますか?`)) return;
    try {
      const res = await fetch(`/api/units/${unit.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      const remaining = units.filter((u) => u.id !== unit.id);
      setUnits(remaining);
      if (activeId === unit.id) {
        const nextId = remaining[0]?.id ?? null;
        setActiveId(nextId);
        if (!nextId) {
          setDocJson(null);
          docJsonRef.current = null;
          lastSavedRef.current = null;
          dirtyRef.current = false;
          setCharCount(0);
          setSaveStatus("saved");
        }
      }
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const openRevisions = async (): Promise<void> => {
    if (!activeId) return;
    try {
      const res = await fetch(`/api/units/${activeId}/revisions`, { cache: "no-store" });
      const data = (await res.json()) as { revisions?: RevisionRow[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "履歴の取得に失敗しました");
      setRevisions(data.revisions ?? []);
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const restoreRevision = async (rev: RevisionRow): Promise<void> => {
    if (!activeId) return;
    if (!confirm("この履歴の内容に復元しますか?(現在の内容は自動で履歴に残ります)")) return;
    try {
      const res = await fetch(`/api/units/${activeId}/revisions/${rev.id}/restore`, {
        method: "POST",
      });
      const data = (await res.json()) as { doc?: DocState; error?: string };
      if (!res.ok || !data.doc) throw new Error(data.error ?? "復元に失敗しました");
      setDocJson(data.doc.docJson);
      docJsonRef.current = data.doc.docJson;
      lastSavedRef.current = data.doc.docJson;
      dirtyRef.current = false;
      setCharCount(data.doc.charCount);
      setSaveStatus("saved");
      setRevisions(null);
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const currentJson = (): string | null => {
    if (editor) return JSON.stringify(editor.getJSON());
    return docJson;
  };

  const exportAs = (format: "md" | "txt" | "narou" | "kakuyomu"): void => {
    const json = currentJson();
    if (!json) return;
    const unit = units.find((u) => u.id === activeId);
    const base = `${work.title}_${unit?.title || "本文"}`.replace(/[\\/:*?"<>|]/g, "_");
    if (format === "md") {
      downloadText(docJsonToMarkdown(json, unit?.title || undefined), `${base}.md`, "text/markdown");
    } else if (format === "txt") {
      downloadText(docJsonToPlain(json, unit?.title || undefined), `${base}.txt`, "text/plain");
    } else if (format === "kakuyomu") {
      downloadText(docJsonToKakuyomu(json), `${base}_kakuyomu.txt`, "text/plain");
    } else {
      downloadText(docJsonToNarou(json), `${base}_narou.txt`, "text/plain");
    }
  };

  const activeUnit = units.find((u) => u.id === activeId) ?? null;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {distributeOpen && (
        <DistributePanel
          work={work}
          units={units}
          onClose={() => setDistributeOpen(false)}
          onCreated={() => {
            void reloadUnits();
          }}
          initialDocumentId={initialDistributeDocId ?? undefined}
        />
      )}
      <aside className="flex w-64 shrink-0 flex-col border-r border-neutral-800">
        <div className="border-b border-neutral-800 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/works"
              className="text-[11px] text-neutral-500 transition-colors hover:text-neutral-300"
            >
              ← 作品一覧
            </Link>
            <Link
              href={`/works/${work.id}/characters`}
              className="ml-auto text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
            >
              人物設定
            </Link>
            <Link
              href={`/works/${work.id}/world`}
              className="text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
            >
              世界観
            </Link>
            <Link
              href={`/works/${work.id}/expressions`}
              className="text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
            >
              表現集
            </Link>
            <Link
              href={`/works/${work.id}/settings`}
              className="text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
            >
              設定集
            </Link>
            <Link
              href={`/works/${work.id}/ruby`}
              className="text-[11px] text-emerald-400 transition-colors hover:text-emerald-300"
            >
              ルビ・圏点
            </Link>
          </div>
          <h1 className="mt-1 truncate text-sm font-semibold">{work.title}</h1>
          <p className="truncate text-[11px] text-neutral-500">{work.author || "作者未設定"}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addUnit();
            }}
            className="mt-3 flex gap-1"
          >
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="話のタイトル"
              className="min-w-0 flex-1 border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              className="shrink-0 bg-emerald-600 px-2 py-1 text-[11px] text-white transition-colors hover:bg-emerald-500"
            >
              追加
            </button>
          </form>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {units.map((unit) => (
            <li key={unit.id} className="group relative">
              <button
                type="button"
                onClick={() => void selectUnit(unit.id)}
                className={`w-full px-2.5 py-2 pr-14 text-left transition-colors ${
                  unit.id === activeId
                    ? "bg-emerald-950/40 text-emerald-200"
                    : "text-neutral-300 hover:bg-neutral-800"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="shrink-0 bg-neutral-800 px-1 py-0 text-[9px] text-neutral-500">
                    {KIND_LABEL[unit.kind]}
                  </span>
                  <span className="min-w-0 truncate text-xs">{unit.title || "(無題)"}</span>
                </span>
                <span className="mt-0.5 block text-[10px] text-neutral-600">
                  {unit.charCount.toLocaleString()} 字
                </span>
              </button>
              <span className="absolute right-1.5 top-1.5 hidden gap-0.5 group-hover:flex">
                <button
                  type="button"
                  onClick={() => void renameUnit(unit)}
                  className="px-1 py-0.5 text-[9px] text-neutral-500 hover:bg-neutral-700 hover:text-neutral-200"
                  title="タイトル変更"
                >
                  編集
                </button>
                <button
                  type="button"
                  onClick={() => void removeUnit(unit)}
                  className="px-1 py-0.5 text-[9px] text-red-400 hover:bg-red-950/40"
                  title="削除"
                >
                  削除
                </button>
              </span>
            </li>
          ))}
          {units.length === 0 && (
            <li className="px-2 py-6 text-center text-[11px] text-neutral-600">
              話がありません。上の欄から追加してください。
            </li>
          )}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-neutral-800 px-4 py-2">
          <span className="truncate text-xs text-neutral-300">
            {activeUnit ? activeUnit.title || "(無題)" : "話を選択してください"}
          </span>
          <span
            className={`shrink-0 text-[10px] ${
              saveStatus === "error"
                ? "text-red-400"
                : saveStatus === "dirty"
                  ? "text-amber-400"
                  : "text-neutral-500"
            }`}
          >
            {STATUS_LABEL[saveStatus]}
          </span>
          <span className="shrink-0 text-[10px] text-neutral-500">
            {charCount.toLocaleString()} 字
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setDistributeOpen(true)}
              className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
            >
              振り分け
            </button>
            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              disabled={!activeId}
              className={`px-2.5 py-1 text-[10px] transition-colors disabled:text-neutral-500 ${
                aiOpen
                  ? "bg-emerald-700 text-white hover:bg-emerald-600"
                  : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
              }`}
            >
              AI
            </button>
            <button
              type="button"
              onClick={() => void save("manual")}
              disabled={!activeId || saveStatus === "saving"}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              保存
            </button>
            <button
              type="button"
              onClick={() => void openRevisions()}
              disabled={!activeId}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              履歴
            </button>
            <button
              type="button"
              onClick={() => exportAs("md")}
              disabled={!activeId}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              Markdown
            </button>
            <button
              type="button"
              onClick={() => exportAs("txt")}
              disabled={!activeId}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              平文
            </button>
            <button
              type="button"
              onClick={() => exportAs("narou")}
              disabled={!activeId}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              なろう
            </button>
            <button
              type="button"
              onClick={() => exportAs("kakuyomu")}
              disabled={!activeId}
              className="bg-neutral-800 px-2.5 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700 disabled:text-neutral-500"
            >
              カクヨム
            </button>
          </div>
        </div>

        {message && (
          <p className="border-b border-red-900/40 bg-red-950/20 px-4 py-1.5 text-[11px] text-red-400">
            {message}
          </p>
        )}

        {activeId ? (
          <>
            <FormatToolbar
              editor={editor}
              voiceEnabled={hasFeature(plan, "voice_input")}
              workId={work.id}
            />
            <NovelEditor editor={editor} />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-neutral-600">
            左の一覧から話を選ぶか、新しい話を追加してください。
          </div>
        )}
      </section>

      {aiOpen && activeId && (
        <AiPanel editor={editor} unitId={activeId} onClose={() => setAiOpen(false)} />
      )}

      {revisions && (
        <aside className="flex w-72 shrink-0 flex-col border-l border-neutral-800 bg-neutral-950">
          <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
            <span className="text-xs font-semibold">保存履歴</span>
            <button
              type="button"
              onClick={() => setRevisions(null)}
              className="text-neutral-500 hover:text-neutral-300"
            >
              ×
            </button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-2">
            {revisions.map((rev) => (
              <li
                key={rev.id}
                className="flex items-center justify-between px-2 py-1.5 text-[11px] hover:bg-neutral-800"
              >
                <span className="text-neutral-300">
                  {new Date(rev.createdAt).toLocaleString("ja-JP")}
                </span>
                <span className="flex items-center gap-2">
                  <span className="bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                    {rev.reason}
                  </span>
                  <span className="text-neutral-500">{rev.charCount}字</span>
                  <button
                    type="button"
                    onClick={() => void restoreRevision(rev)}
                    className="bg-emerald-700 px-2 py-0.5 text-white hover:bg-emerald-600"
                  >
                    復元
                  </button>
                </span>
              </li>
            ))}
            {revisions.length === 0 && (
              <li className="px-2 py-6 text-center text-[11px] text-neutral-600">
                履歴がまだありません。
              </li>
            )}
          </ul>
        </aside>
      )}
    </div>
  );
}
