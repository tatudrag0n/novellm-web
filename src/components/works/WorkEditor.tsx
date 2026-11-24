"use client";

import Link from "next/link";
import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { AiPanel } from "@/components/ai/AiPanel";
import { FormatToolbar, NovelEditor, useNovelEditor } from "@/components/editor/NovelEditor";
import { countChars } from "@/lib/docText";
import { hasFeature, type PlanId } from "@/lib/billing/plans";
import { docJsonToKakuyomu, docJsonToMarkdown, docJsonToNarou, docJsonToPlain } from "@/lib/works/export";
import { DistributePanel } from "@/components/works/DistributePanel";
import { ProvenanceMeter } from "@/components/works/ProvenanceMeter";
import { PublishPanel } from "@/components/works/PublishPanel";
import {
  clearHints,
  createHintBag,
  registerHintText,
  setPasteRecorder,
  snapshotHints,
  type ProvenanceHintBag,
} from "@/lib/editor/provenance-hints";
import { EditorBlockFrame, type MoveDirection } from "@/components/works/EditorBlockFrame";
import {
  BLOCK_HEIGHT_MIN_PX,
  DEFAULT_EDITOR_SIZES,
  DEFAULT_EDITOR_LAYOUT,
  EDITOR_LAYOUT_STORAGE_KEY,
  EDITOR_LAYOUT_STORAGE_KEY_V1,
  LANES,
  LANE_LABELS,
  clampBlockHeight,
  clampLaneWidth,
  EDITOR_LAYOUT_PRESETS,
  isBlockHidden,
  isHideableBlock,
  laneOfBlock,
  moveBlock,
  parseEditorLayout,
  resetEditorLayout,
  serializeEditorLayout,
  withBlockHeight,
  withBlockHidden,
  withLaneWidth,
  type EditorBlockId,
  type EditorLayout,
  type EditorLayoutSizes,
  type Lane,
} from "@/lib/works/editor-layout";
import type { DocState, RevisionRow, UnitRow, WorkRow } from "@/lib/works/types";

type SaveStatus = "saved" | "dirty" | "saving" | "error";

/** サイズ変更ドラッグの状態。プレビューを保持し、離したときに保存する */
type ResizeDrag =
  | {
      kind: "lane";
      side: "left" | "right";
      startX: number;
      startWidth: number;
      preview: EditorLayoutSizes;
    }
  | {
      kind: "height";
      id: EditorBlockId;
      startY: number;
      startHeight: number;
      preview: EditorLayoutSizes;
    };

/** 話一覧の非表示設定の保存キー(端末ごと) */
const OUTLINE_HIDDEN_STORAGE_KEY = "novellm:works-editor-outline-hidden";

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
  initialUnitId,
  plan,
  initialDistributeDocId,
}: {
  work: WorkRow;
  initialUnits: UnitRow[];
  initialDoc: DocState | null;
  /** URL から指定された最初に開く話。無効なら先頭の話を使う */
  initialUnitId?: string | null;
  plan: PlanId;
  /** 設定集から「本文として振り分け」で来たときの資料 ID。振り分けパネルを自動で開く */
  initialDistributeDocId?: string | null;
}) {
  const firstUnitId =
    initialUnits.find((unit) => unit.id === initialUnitId)?.id ?? initialUnits[0]?.id ?? null;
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
  // memo 化した AiPanel を親の再レンダリングから守るため、参照を安定させる
  const closeAiPanel = useCallback(() => setAiOpen(false), []);

  // ---- 公開設定・来歴（AI 生成度） ----
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishInfo, setPublishInfo] = useState({
    visibility: work.visibility,
    publicSlug: work.publicSlug,
    description: work.description,
    showProvenance: work.showProvenance,
  });
  const [provenanceNonce, setProvenanceNonce] = useState(0);
  const hintBagRef = useRef<ProvenanceHintBag>(createHintBag());
  const registerAiText = useCallback((text: string): void => {
    registerHintText(hintBagRef.current, "ai", text);
  }, []);
  useEffect(() => {
    setPasteRecorder((text) => registerHintText(hintBagRef.current, "paste", text));
    return () => setPasteRecorder(null);
  }, []);
  // 話を切り替えたらヒントは持ち越さない（別話の段落と混ざらないように）
  useEffect(() => {
    hintBagRef.current = createHintBag();
  }, [activeId]);

  // ---- 画面ブロックの配置(端末ごとに localStorage へ保存) ----
  const [layout, setLayout] = useState<EditorLayout>(DEFAULT_EDITOR_LAYOUT);
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [draggingBlockId, setDraggingBlockId] = useState<EditorBlockId | null>(null);
  const [dropTarget, setDropTarget] = useState<{ lane: Lane; index: number } | null>(null);
  const [resize, setResize] = useState<ResizeDrag | null>(null);
  // 高さハンドルをつかんでいる間は HTML5 DnD を始めない
  const suppressDragRef = useRef(false);
  // 「初期配置に戻す」などの一時メッセージ
  const [layoutNotice, setLayoutNotice] = useState<string | null>(null);
  const layoutNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (layoutNoticeTimer.current) clearTimeout(layoutNoticeTimer.current);
    };
  }, []);

  // SSR の初期 HTML は既定配置のまま、ハイドレーション後にだけ localStorage から復元する
  useEffect(() => {
    queueMicrotask(() => {
      let stored: string | null = null;
      let migrated = false;
      try {
        stored = window.localStorage.getItem(EDITOR_LAYOUT_STORAGE_KEY);
        if (stored === null) {
          // v2 が無ければ v1 から移行する(lanes は引き継ぎ、sizes は既定)
          const legacy = window.localStorage.getItem(EDITOR_LAYOUT_STORAGE_KEY_V1);
          if (legacy !== null) {
            stored = legacy;
            migrated = true;
          }
        }
      } catch {
        stored = null;
      }
      let parsed = parseEditorLayout(stored);
      // 旧「話一覧の表示状態」キー(PR #18 で一時的に使った保存形式)があれば配置へ取り込む
      try {
        const outlineStored = window.localStorage.getItem(OUTLINE_HIDDEN_STORAGE_KEY);
        if (outlineStored !== null) {
          parsed = withBlockHidden(parsed, "outline", outlineStored === "1");
          migrated = true;
          window.localStorage.removeItem(OUTLINE_HIDDEN_STORAGE_KEY);
        } else if (stored === null && window.innerWidth < 768) {
          // 未設定のスマホ幅では、話一覧を隠した状態から始める(保存は利用者の操作時に行う)
          parsed = withBlockHidden(parsed, "outline", true);
        }
      } catch {
        // 読めなければ表示したままにする
      }
      setLayout(parsed);
      if (migrated) {
        try {
          window.localStorage.setItem(EDITOR_LAYOUT_STORAGE_KEY, serializeEditorLayout(parsed));
          window.localStorage.removeItem(EDITOR_LAYOUT_STORAGE_KEY_V1);
        } catch {
          // 移行できなくても既定配置で動く
        }
      }
    });
  }, []);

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
    const sentHints = snapshotHints(hintBagRef.current);
    try {
      const res = await fetch(`/api/units/${unitId}/doc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docJson: json, reason, hints: sentHints }),
        keepalive,
      });
      const data = (await res.json()) as { doc?: DocState; error?: string };
      if (!res.ok || !data.doc) throw new Error(data.error ?? "保存に失敗しました");
      clearHints(hintBagRef.current, sentHints);
      setProvenanceNonce((n) => n + 1);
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
      // 既に dirty なら setSaveStatus を呼ばない
      // (キーストロークごとの React 状態更新・再レンダリングを抑える)
      if (!dirtyRef.current) {
        dirtyRef.current = true;
        setSaveStatus("dirty");
      }
      // 文字数は入力をある程度やめたタイミングで 1 回だけ数える
      // (長編では本文全体の走査が重いため、頻度を抑える)
      if (!charTimerRef.current) {
        charTimerRef.current = setTimeout(() => {
          charTimerRef.current = null;
          const current = editorRef.current;
          if (current) setCharCount(countChars(current.getText()));
        }, 800);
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
    // スマホ幅では、話を選んだら一覧を閉じて本文に集中できるようにする
    if (typeof window !== "undefined" && window.innerWidth < 768) toggleOutline(true);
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

  // ---- 画面ブロックの配置(並べ替え・端末ごとの保存) ----
  const outlineHidden = isBlockHidden(layout, "outline");

  const blockVisible = (id: EditorBlockId): boolean => {
    // 配置で非表示にしたブロックは、編集モードでのみ(プレースホルダとして)見える
    if (isBlockHidden(layout, id)) return layoutEditMode;
    if (id === "ai") return layoutEditMode || (aiOpen && activeId !== null);
    if (id === "revisions") return layoutEditMode || revisions !== null;
    return true;
  };

  const visibleLanes: Record<Lane, EditorBlockId[]> = {
    left: layout.lanes.left.filter(blockVisible),
    main: layout.lanes.main.filter(blockVisible),
    right: layout.lanes.right.filter(blockVisible),
  };

  const rowCount = Math.max(
    1,
    visibleLanes.left.length,
    visibleLanes.main.length,
    visibleLanes.right.length,
  );
  const gridTemplateRows =
    rowCount <= 1 ? "minmax(0, 1fr)" : `repeat(${rowCount - 1}, auto) minmax(0, 1fr)`;
  // Esc で編集モードを抜ける(リスナーは必ずクリーンアップする)
  useEffect(() => {
    if (!layoutEditMode) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setLayoutEditMode(false);
      setDraggingBlockId(null);
      setDropTarget(null);
      setResize(null);
      suppressDragRef.current = false;
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [layoutEditMode]);

  // ドラッグ中はプレビューのサイズで描画し、離したときに保存する
  const activeSizes: EditorLayoutSizes = resize ? resize.preview : layout.sizes;

  const showLeftLane = layoutEditMode || visibleLanes.left.length > 0;
  const showRightLane = layoutEditMode || visibleLanes.right.length > 0;
  const gridTemplateColumns = `${showLeftLane ? `${activeSizes.lanes.left}px` : "0px"} minmax(0, 1fr) ${
    showRightLane ? `${activeSizes.lanes.right}px` : "0px"
  }`;

  /** ブロックが今どのレーンの何番目にいるか */
  const spotOf = (id: EditorBlockId): { lane: Lane; index: number; last: boolean } | null => {
    for (const lane of LANES) {
      const index = visibleLanes[lane].indexOf(id);
      if (index >= 0) return { lane, index, last: index === visibleLanes[lane].length - 1 };
    }
    return null;
  };

  const persistLayout = (next: EditorLayout): void => {
    setLayout(next);
    try {
      window.localStorage.setItem(EDITOR_LAYOUT_STORAGE_KEY, serializeEditorLayout(next));
    } catch {
      // localStorage が使えない環境でも並べ替え自体は続けられる
    }
  };

  /** 話一覧の表示切り替え(ツールバーのボタンと一覧内の「隠す」から使う) */
  const toggleOutline = (hidden: boolean): void => {
    persistLayout(withBlockHidden(layout, "outline", hidden));
  };

  /** プリセット配置を適用する */
  const applyLayoutPreset = (presetId: string): void => {
    const preset = EDITOR_LAYOUT_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    persistLayout(preset.build());
    if (layoutNoticeTimer.current) clearTimeout(layoutNoticeTimer.current);
    setLayoutNotice(`配置プリセット「${preset.label}」を適用しました`);
    layoutNoticeTimer.current = setTimeout(() => setLayoutNotice(null), 4000);
  };

  const restoreDefaultLayout = (): void => {
    setLayout(resetEditorLayout());
    try {
      window.localStorage.removeItem(EDITOR_LAYOUT_STORAGE_KEY);
      window.localStorage.removeItem(EDITOR_LAYOUT_STORAGE_KEY_V1);
    } catch {
      // 消せなくても既定配置には戻せる
    }
    if (layoutNoticeTimer.current) clearTimeout(layoutNoticeTimer.current);
    setLayoutNotice("配置を初期配置に戻しました");
    layoutNoticeTimer.current = setTimeout(() => setLayoutNotice(null), 4000);
  };

  /** 編集モードを抜ける。ドラッグ中の状態も破棄する */
  const exitLayoutEditMode = (): void => {
    setLayoutEditMode(false);
    setDraggingBlockId(null);
    setDropTarget(null);
    setResize(null);
    suppressDragRef.current = false;
  };

  /** ツールバー / 操作バーのトグル。ON/OFF どちらでも押せる */
  const toggleLayoutEditMode = (): void => {
    if (layoutEditMode) exitLayoutEditMode();
    else setLayoutEditMode(true);
  };

  /** ドロップ位置(移動前の並びでの挿入位置)へブロックを動かす */
  const dropTo = (id: EditorBlockId, lane: Lane, insertIndex: number): void => {
    const fromLane = laneOfBlock(layout, id);
    const fromIndex = fromLane ? layout.lanes[fromLane].indexOf(id) : -1;
    let target = insertIndex;
    // 同じレーンの中で後ろへ動かすときは、取り除いた分だけ位置がずれる
    if (fromLane === lane && fromIndex >= 0 && fromIndex < insertIndex) target -= 1;
    persistLayout(moveBlock(layout, id, lane, target));
  };

  const handleDragStart = (event: ReactDragEvent<HTMLDivElement>, id: EditorBlockId): void => {
    if (suppressDragRef.current) {
      event.preventDefault();
      return;
    }
    setDraggingBlockId(id);
    setDropTarget(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  };

  const handleDragOverBlock = (
    event: ReactDragEvent<HTMLDivElement>,
    lane: Lane,
    index: number,
  ): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rect = event.currentTarget.getBoundingClientRect();
    const isAfter = event.clientY - rect.top > rect.height / 2;
    setDropTarget({ lane, index: isAfter ? index + 1 : index });
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>, lane: Lane, index: number): void => {
    event.preventDefault();
    const id = draggingBlockId;
    setDraggingBlockId(null);
    setDropTarget(null);
    if (!id) return;
    dropTo(id, lane, index);
  };

  const handleDragEnd = (): void => {
    setDraggingBlockId(null);
    setDropTarget(null);
  };

  const moveBlockByButton = (id: EditorBlockId, direction: MoveDirection): void => {
    const lane = laneOfBlock(layout, id);
    if (!lane) return;
    const index = layout.lanes[lane].indexOf(id);
    if (direction === "up") {
      if (index > 0) persistLayout(moveBlock(layout, id, lane, index - 1));
      return;
    }
    if (direction === "down") {
      if (index < layout.lanes[lane].length - 1) persistLayout(moveBlock(layout, id, lane, index + 1));
      return;
    }
    const nextLane = LANES[LANES.indexOf(lane) + (direction === "left" ? -1 : 1)];
    if (!nextLane) return;
    persistLayout(moveBlock(layout, id, nextLane, Math.min(index, layout.lanes[nextLane].length)));
  };

  // ---- サイズ変更(編集モードのレーン幅 / ブロック高さ) ----
  const startLaneResize = (
    side: "left" | "right",
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setResize({
      kind: "lane",
      side,
      startX: event.clientX,
      startWidth: activeSizes.lanes[side],
      preview: activeSizes,
    });
  };

  const startHeightResize = (
    id: EditorBlockId,
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    // 高さハンドルをつかんでいる間はブロックの並べ替え(HTML5 DnD)を始めない
    suppressDragRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const frame = event.currentTarget.closest<HTMLElement>("[data-editor-block]");
    const measured = Math.round(frame?.getBoundingClientRect().height ?? BLOCK_HEIGHT_MIN_PX);
    setResize({
      kind: "height",
      id,
      startY: event.clientY,
      startHeight: clampBlockHeight(measured),
      preview: activeSizes,
    });
  };

  const handleResizeMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!resize) return;
    event.preventDefault();
    if (resize.kind === "lane") {
      const delta = event.clientX - resize.startX;
      const next = clampLaneWidth(
        resize.side,
        resize.side === "left" ? resize.startWidth + delta : resize.startWidth - delta,
      );
      setResize({
        ...resize,
        preview: { ...resize.preview, lanes: { ...resize.preview.lanes, [resize.side]: next } },
      });
      return;
    }
    const next = clampBlockHeight(resize.startHeight + (event.clientY - resize.startY));
    setResize({
      ...resize,
      preview: { ...resize.preview, heights: { ...resize.preview.heights, [resize.id]: next } },
    });
  };

  /** ドラッグ終了時にまとめて保存する(ドラッグ中はプレビューのみ) */
  const finishResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!resize) return;
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    persistLayout({ ...layout, sizes: resize.preview });
    setResize(null);
    suppressDragRef.current = false;
  };

  const resetLaneWidth = (side: "left" | "right"): void => {
    persistLayout(withLaneWidth(layout, side, DEFAULT_EDITOR_SIZES.lanes[side]));
  };

  const resetBlockHeight = (id: EditorBlockId): void => {
    persistLayout(withBlockHeight(layout, id, null));
  };

  const frameFor = (id: EditorBlockId, children: ReactNode): ReactNode => {
    const spot = spotOf(id);
    if (!spot) return null;
    const hiddenInEdit = layoutEditMode && isBlockHidden(layout, id);
    const frameChildren = hiddenInEdit ? (
      <div className="flex flex-1 items-center justify-center p-3 text-center text-[11px] text-neutral-500">
        非表示中です。「表示する」で戻せます
      </div>
    ) : (
      children
    );
    const headerAction = !layoutEditMode
      ? undefined
      : hiddenInEdit
        ? { label: "表示する", onClick: () => persistLayout(withBlockHidden(layout, id, false)) }
        : isHideableBlock(id)
          ? { label: "隠す", onClick: () => persistLayout(withBlockHidden(layout, id, true)) }
          : undefined;
    const laneList = layout.lanes[spot.lane];
    const position = laneList.indexOf(id);
    const laneIndex = LANES.indexOf(spot.lane);
    return (
      <EditorBlockFrame
        key={id}
        blockId={id}
        lane={spot.lane}
        column={laneIndex + 1}
        rowStart={spot.index + 1}
        stretchToEnd={spot.last}
        editMode={layoutEditMode}
        dropBefore={dropTarget?.lane === spot.lane && dropTarget.index === spot.index}
        dropAfter={dropTarget?.lane === spot.lane && dropTarget.index === spot.index + 1}
        canMove={{
          up: position > 0,
          down: position < laneList.length - 1,
          left: laneIndex > 0,
          right: laneIndex < LANES.length - 1,
        }}
        onDragStart={(event) => handleDragStart(event, id)}
        onDragEnd={handleDragEnd}
        onDragOver={(event) => handleDragOverBlock(event, spot.lane, spot.index)}
        onDrop={(event) => handleDrop(event, spot.lane, spot.index)}
        onMove={(direction) => moveBlockByButton(id, direction)}
        headerAction={headerAction}
        minHeight={id === "body" ? "16rem" : id === "toolbar" ? "2.5rem" : "8rem"}
        contentSized={id === "toolbar"}
        explicitHeight={id === "toolbar" ? undefined : (activeSizes.heights[id] ?? undefined)}
        heightHandle={
          layoutEditMode && id !== "toolbar"
            ? {
                value: activeSizes.heights[id] ?? null,
                onPointerDown: (event) => startHeightResize(id, event),
                onPointerMove: handleResizeMove,
                onPointerUp: finishResize,
                onPointerCancel: finishResize,
                onDoubleClick: () => resetBlockHeight(id),
              }
            : undefined
        }
      >
        {frameChildren}
      </EditorBlockFrame>
    );
  };

  const outlineBlock = (
    <aside className="flex h-full min-h-0 w-full flex-col border-r border-neutral-800">
      <div className="border-b border-neutral-800 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/works"
            className="text-[11px] text-neutral-500 transition-colors hover:text-neutral-300"
          >
            ← 作品一覧
          </Link>
          <Link
            href={`/works/${work.id}/chat`}
            className="ml-auto bg-emerald-950/50 px-2 py-1 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-950"
          >
            AIチャット
          </Link>
          <Link
            href={`/works/${work.id}/characters`}
            className="text-[11px] text-neutral-400 transition-colors hover:text-emerald-300"
          >
            設定・素材を管理 →
          </Link>
          <button
            type="button"
            onClick={() => toggleOutline(true)}
            title="話一覧を隠して本文を広く使う"
            className="px-2 py-1 text-[11px] text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-neutral-200 max-sm:py-2"
          >
            隠す
          </button>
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
      <ProvenanceMeter workId={work.id} activeUnitId={activeId} nonce={provenanceNonce} />
    </aside>
  );

  const toolbarBlock = (
    <div className="flex flex-wrap items-center gap-2 border-b border-neutral-800 px-4 py-2">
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
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1 [&>*]:whitespace-nowrap">
        <button
          type="button"
          onClick={() => toggleOutline(!outlineHidden)}
          aria-pressed={!outlineHidden}
          title={outlineHidden ? "話一覧を表示する" : "話一覧を隠す"}
          className={`border px-2 py-0.5 text-[11px] transition-colors max-sm:py-1.5 ${
            outlineHidden
              ? "border-neutral-700 text-neutral-400 hover:border-emerald-600 hover:text-emerald-300"
              : "border-emerald-700 text-emerald-300 hover:bg-emerald-950/50"
          }`}
        >
          話一覧
        </button>
        <button
          type="button"
          onClick={() => {
            setLayoutEditMode((value) => !value);
            setDraggingBlockId(null);
            setDropTarget(null);
          }}
          aria-pressed={layoutEditMode}
          title="画面ブロックの配置をドラッグで並べ替えます"
          className={`border px-2 py-0.5 text-[11px] transition-colors ${
            layoutEditMode
              ? "border-emerald-600 bg-emerald-800 text-white hover:bg-emerald-700"
              : "border-neutral-700 text-neutral-300 hover:border-emerald-600 hover:text-emerald-300"
          }`}
        >
          配置を編集
        </button>
        <button
          type="button"
          onClick={() => setDistributeOpen(true)}
          className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
        >
          振り分け
        </button>
        <button
          type="button"
          onClick={() => setPublishOpen(true)}
          className={`border px-2 py-0.5 text-[11px] transition-colors ${
            publishInfo.visibility === "public"
              ? "border-emerald-600 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60"
              : "border-neutral-700 text-neutral-300 hover:border-emerald-600 hover:text-emerald-300"
          }`}
          title="作品の公開設定（公開ページと AI 生成度の証明）"
        >
          {publishInfo.visibility === "public" ? "公開中" : "公開設定"}
        </button>
        <Link
          href={`/works/${work.id}/chat`}
          className="bg-emerald-700 px-2.5 py-1 text-[10px] text-white transition-colors hover:bg-emerald-600"
        >
          AIチャット
        </Link>
        <button
          type="button"
          onClick={() => setAiOpen((v) => !v)}
          disabled={!activeId}
          className={`px-2.5 py-1 text-[10px] transition-colors disabled:text-neutral-500 ${
            aiOpen
              ? "bg-neutral-700 text-white hover:bg-neutral-600"
              : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
          }`}
          title="本文を見ながら使う従来のクイック操作"
        >
          クイックAI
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
  );

  const bodyBlock = (
    <section className="flex h-full min-h-0 min-w-0 flex-col">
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
  );

  const aiBlock =
    aiOpen && activeId ? (
      <AiPanel editor={editor} unitId={activeId} onClose={closeAiPanel} onAiInsert={registerAiText} />
    ) : layoutEditMode ? (
      <div className="flex h-full min-h-0 items-center justify-center border border-dashed border-neutral-700 p-2 text-center text-[11px] text-neutral-500">
        AIパネル(ツールバーの AI ボタンで開きます)
      </div>
    ) : null;

  const revisionsBlock = revisions ? (
    <aside className="flex h-full min-h-0 w-full flex-col border-l border-neutral-800 bg-neutral-950">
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
  ) : layoutEditMode ? (
    <div className="flex h-full min-h-0 items-center justify-center border border-dashed border-neutral-700 p-2 text-center text-[11px] text-neutral-500">
      保存履歴(ツールバーの履歴ボタンで開きます)
    </div>
  ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {layoutEditMode && (
        <div
          role="region"
          aria-label="配置編集モードの操作バー"
          className="fixed inset-x-0 top-0 z-50 flex flex-wrap items-center gap-2 border-b-2 border-emerald-500 bg-emerald-950/95 px-3 py-1.5 text-[11px] text-emerald-100 shadow-lg backdrop-blur"
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400"
            />
            配置の編集中
          </span>
          <span className="text-emerald-400/90">
            ブロックをドラッグ、または ↑↓←→ で移動できます(編集中は中身を操作できません)。Esc で終了
          </span>
          <span className="flex flex-wrap items-center gap-1">
            {EDITOR_LAYOUT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyLayoutPreset(preset.id)}
                className="border border-emerald-800 bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-100 transition-colors hover:bg-emerald-900/80 max-sm:py-1.5"
              >
                {preset.label}
              </button>
            ))}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={restoreDefaultLayout}
              className="border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
            >
              初期配置に戻す
            </button>
            <button
              type="button"
              onClick={exitLayoutEditMode}
              className="border border-emerald-700 bg-emerald-900/40 px-2 py-0.5 text-[11px] text-emerald-200 transition-colors hover:bg-emerald-900/70"
            >
              完了
            </button>
          </div>
        </div>
      )}

      {/* どこのブロック・レーンにも属さない常設の脱出ハッチ(グリッドの外) */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-wrap items-center justify-end gap-2">
        {layoutNotice && (
          <span className="border border-emerald-700 bg-emerald-950/95 px-2.5 py-1.5 text-[11px] text-emerald-200 shadow-lg">
            {layoutNotice}
          </span>
        )}
        {layoutEditMode && (
          <button
            type="button"
            onClick={restoreDefaultLayout}
            className="border border-neutral-600 bg-neutral-900/95 px-3 py-2 text-xs text-neutral-200 shadow-lg transition-colors hover:border-emerald-500 hover:text-emerald-300"
          >
            初期配置に戻す
          </button>
        )}
        <button
          type="button"
          onClick={toggleLayoutEditMode}
          aria-pressed={layoutEditMode}
          title={layoutEditMode ? "配置の編集を終える(Esc)" : "画面ブロックの配置を編集する"}
          className={`border px-3 py-2 text-xs font-semibold shadow-lg transition-colors ${
            layoutEditMode
              ? "border-emerald-500 bg-emerald-700 text-white hover:bg-emerald-600"
              : "border-emerald-700 bg-neutral-900/95 text-emerald-300 hover:bg-emerald-900/60"
          }`}
        >
          {layoutEditMode ? "完了" : "配置を編集"}
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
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

        {publishOpen && (
          <PublishPanel
            work={{ ...work, ...publishInfo }}
            onClose={() => setPublishOpen(false)}
            onSaved={(saved) =>
              setPublishInfo({
                visibility: saved.visibility,
                publicSlug: saved.publicSlug,
                description: saved.description,
                showProvenance: saved.showProvenance,
              })
            }
          />
        )}

        <div
          className="grid min-h-0 flex-1 overflow-hidden"
          style={{ gridTemplateColumns, gridTemplateRows }}
        >
          {frameFor("outline", outlineBlock)}
          {frameFor("toolbar", toolbarBlock)}
          {frameFor("body", bodyBlock)}
          {frameFor("ai", aiBlock)}
          {frameFor("revisions", revisionsBlock)}

          {/* 編集モードでは空のレーンにもドロップできるようにする */}
          {layoutEditMode &&
            LANES.map((lane, laneIndex) => {
              if (visibleLanes[lane].length > 0) return null;
              const isOver = dropTarget?.lane === lane;
              return (
                <div
                  key={`lane-drop-${lane}`}
                  style={{ gridColumn: laneIndex + 1, gridRow: "1 / -1" }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDropTarget({ lane, index: 0 });
                  }}
                  onDrop={(event) => handleDrop(event, lane, 0)}
                  className={`flex min-h-0 items-center justify-center border border-dashed text-center text-[11px] ${
                    isOver
                      ? "border-emerald-500 bg-emerald-950/30 text-emerald-300"
                      : "border-neutral-700 text-neutral-500"
                  }`}
                >
                  {LANE_LABELS[lane]}へドロップ
                </div>
              );
            })}
        </div>

        {/* 編集モード: レーン境界のスプリッタで幅を変更する */}
        {layoutEditMode && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="左カラムの幅を変更"
              title="ドラッグで幅を変更(ダブルクリックで既定に戻す)"
              style={{ left: activeSizes.lanes.left - 4 }}
              className="absolute inset-y-0 z-30 w-2 cursor-col-resize bg-emerald-500/20 transition-colors hover:bg-emerald-400/50"
              onPointerDown={(event) => startLaneResize("left", event)}
              onPointerMove={handleResizeMove}
              onPointerUp={finishResize}
              onPointerCancel={finishResize}
              onDoubleClick={() => resetLaneWidth("left")}
            />
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="右カラムの幅を変更"
              title="ドラッグで幅を変更(ダブルクリックで既定に戻す)"
              style={{ right: activeSizes.lanes.right - 4 }}
              className="absolute inset-y-0 z-30 w-2 cursor-col-resize bg-emerald-500/20 transition-colors hover:bg-emerald-400/50"
              onPointerDown={(event) => startLaneResize("right", event)}
              onPointerMove={handleResizeMove}
              onPointerUp={finishResize}
              onPointerCancel={finishResize}
              onDoubleClick={() => resetLaneWidth("right")}
            />
          </>
        )}
      </div>
    </div>
  );
}
