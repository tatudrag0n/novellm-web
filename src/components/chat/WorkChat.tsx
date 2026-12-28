"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, {
  KeyboardEvent,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { callAiEndpoint } from "@/lib/ai/client-executor";
import { getChatPlaceholder, getChatTemplates } from "@/lib/ai/chat-templates";
import {
  buildHistoryPayload,
  clearChatHistory,
  loadChatHistory,
  saveChatHistory,
  type ChatMessage,
} from "@/lib/ai/chat-history";
import { readStoredProviderId } from "@/lib/ai/provider-preference";
import type { ChatActionResult } from "@/lib/ai/chat-actions";
import type { DistributionCounts, DistributionPlan } from "@/lib/ai/distribute";
import type { AiFindingRow } from "@/lib/ai/store";
import type { ProviderRecord } from "@/lib/byok/types";
import type { CharacterRow } from "@/lib/characters/types";
import type { SettingDocumentRow } from "@/lib/settings/types";
import type { UnitRow, WorkRow } from "@/lib/works/types";
import type { TimelinePointRow, WorldTermRow } from "@/lib/world/types";
import { ChatMarkdown } from "./ChatMarkdown";

function messageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function welcomeMessage(workTitle: string): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    text: `「${workTitle}」について、何を進めますか？ 校正、続きを書く、設定の保存や更新、設定メモの整理まで、この画面でまとめてできます。`,
  };
}

function jpNumber(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw);
  const digits: Record<string, number> = {
    〇: 0,
    零: 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (raw.includes("十")) {
    const [left, right] = raw.split("十");
    const tens = left === "" ? 1 : digits[left] ?? 0;
    const ones = right === "" ? 0 : digits[right] ?? 0;
    const result = tens * 10 + ones;
    return result > 0 ? result : null;
  }
  if ([...raw].every((character) => character in digits)) {
    const value = [...raw].reduce((total, character) => total * 10 + digits[character]!, 0);
    return value > 0 ? value : null;
  }
  return null;
}

/** 話・章・シーン・エピソードの番号やタイトルを、作品内の本文に解決する */
function findUnit(text: string, units: UnitRow[]): UnitRow | null {
  const titled = units
    .filter((unit) => unit.title.trim().length >= 2 && text.includes(unit.title.trim()))
    .sort((a, b) => b.title.length - a.title.length);
  if (titled[0]) return titled[0];

  const match = text.match(/第?([0-9]+|[〇零一二三四五六七八九十]+)(話|章|シーン|エピソード)(?:目)?/);
  if (!match) return null;
  const number = jpNumber(match[1]!);
  if (!number || number < 1) return null;
  const kind = match[2] === "章" ? "chapter" : match[2] === "シーン" ? "scene" : "episode";
  return units.filter((unit) => unit.kind === kind)[number - 1] ?? null;
}

/** 会話履歴から直近で言及・操作された話を特定する */
function findRecentUnit(messages: ChatMessage[], units: UnitRow[]): UnitRow | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    if (msg.findings?.unit) {
      const match = units.find((u) => u.id === msg.findings!.unit.id);
      if (match) return match;
    }
    if (msg.generated?.unit) {
      const match = units.find((u) => u.id === msg.generated!.unit.id);
      if (match) return match;
    }
    if (msg.assist?.unit) {
      const match = units.find((u) => u.id === msg.assist!.unit.id);
      if (match) return match;
    }
    if (msg.role === "user") {
      const match = findUnit(msg.text, units);
      if (match) return match;
    }
  }
  return null;
}

function mergePlan(target: DistributionPlan, addition: DistributionPlan): void {
  const merge = <T,>(targetItems: T[], nextItems: T[], key: (value: T) => string): void => {
    const seen = new Set(targetItems.map(key));
    for (const item of nextItems) {
      const itemKey = key(item);
      if (!itemKey || seen.has(itemKey)) continue;
      seen.add(itemKey);
      targetItems.push(item);
    }
  };
  merge(target.characters, addition.characters, (item) => item.name.trim().toLowerCase());
  merge(target.worldTerms, addition.worldTerms, (item) => item.term.trim().toLowerCase());
  merge(target.timeline, addition.timeline, (item) => item.title.trim().toLowerCase());
  merge(target.expressions, addition.expressions, (item) => item.text.trim().toLowerCase());
}

function planCount(plan: DistributionPlan): number {
  return plan.characters.length + plan.worldTerms.length + plan.timeline.length + plan.expressions.length;
}

function settingsMemoFromMessage(message: string): string {
  const lineBreak = message.indexOf("\n");
  if (lineBreak >= 0) return message.slice(lineBreak + 1).trim();
  const colon = message.search(/[：:]/);
  return colon >= 0 ? message.slice(colon + 1).trim() : "";
}

/** AIアシストの結果を既存エディタと同じ「段落だけの本文」へ変換する */
function plainTextToDocJson(text: string): string {
  const content = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n+$/, "")
    .split("\n")
    .map((line) =>
      line === "" ? { type: "paragraph" } : { type: "paragraph", content: [{ type: "text", text: line }] },
    );
  return JSON.stringify({ type: "doc", content });
}

export interface ChatComposerHandle {
  setDraft: (text: string) => void;
  focus: () => void;
}

interface ChatComposerProps {
  loading: boolean;
  placeholder: string;
  onSend: (message: string) => void;
}

/**
 * テキストボックスを独立コンポーネント化し、
 * 入力中のキーストロークで会話履歴全体が再レンダリングされるのを防ぐ。
 *
 * さらに textarea 自体を非制御(uncontrolled)にし、
 * キーストロークごとの React 再レンダリング自体も発生させない。
 * 日本語 IME の変換中も React が値へ介入しないため、入力が重くならない。
 * 送信ボタンの有効/無効だけを、空⇔非空の切り替わり時にのみ state で更新する。
 *
 * textarea は 16px(text-base)必須。iOS WebKit は 16px 未満の入力欄に
 * フォーカスすると自動ズームし、ズームしたままの入力で描画が重くなるため。
 */
const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(function ChatComposer(
  { loading, placeholder, onSend },
  ref,
) {
  const [hasText, setHasText] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // 連続した onChange で同じ真偽値への setState を繰り返さないためのキャッシュ
  const hasTextRef = useRef(false);

  const updateHasText = (value: string): void => {
    const next = value.trim() !== "";
    if (hasTextRef.current === next) return;
    hasTextRef.current = next;
    setHasText(next);
  };

  useImperativeHandle(ref, () => ({
    setDraft: (text: string) => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.value = text;
      updateHasText(text);
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.selectionStart = textarea.value.length;
        textarea.selectionEnd = textarea.value.length;
      });
    },
    focus: () => {
      textareaRef.current?.focus();
    },
  }));

  const handleSend = (): void => {
    const textarea = textareaRef.current;
    const trimmed = (textarea?.value ?? "").trim();
    if (!trimmed || loading) return;
    onSend(trimmed);
    if (textarea) textarea.value = "";
    updateHasText("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // 日本語 IME 変換中の Enter は確定操作なので送信をスキップ
    if (event.nativeEvent.isComposing || event.key === "Process" || event.keyCode === 229) {
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        handleSend();
      }}
      className="shrink-0 border-x border-b border-neutral-800 bg-neutral-900 p-3"
    >
      <textarea
        ref={textareaRef}
        defaultValue=""
        onChange={(event) => updateHasText(event.target.value)}
        onKeyDown={onKeyDown}
        rows={3}
        spellCheck={false}
        disabled={loading}
        placeholder={placeholder}
        className="w-full resize-none border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-base leading-6 text-neutral-100 outline-none placeholder:text-neutral-500 focus:border-emerald-600 disabled:opacity-60"
      />
      <div className="mt-2 flex items-center gap-3">
        <p className="text-[11px] text-neutral-500">Enterで送信 ・ Shift + Enterで改行</p>
        <button
          type="submit"
          disabled={loading || !hasText}
          className="ml-auto bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
        >
          {loading ? (
            <>
              <span className="motion-spinner mr-1.5" aria-hidden />
              処理中…
            </>
          ) : (
            "送信"
          )}
        </button>
      </div>
    </form>
  );
});

/** 自動バックアップへの「取り消す」ボタン。復元前の状態も自動保存される */
function UndoBackupButton({ workId, backupId }: { workId: string; backupId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const onUndo = async (): Promise<void> => {
    if (state === "working" || state === "done") return;
    setState("working");
    try {
      const res = await fetch(`/api/works/${workId}/ai-backups/${backupId}/restore`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? "復元できませんでした");
      setState("done");
      router.refresh();
    } catch {
      setState("error");
    }
  };
  return (
    <button
      type="button"
      onClick={() => void onUndo()}
      disabled={state === "working" || state === "done"}
      className="border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-50"
    >
      {state === "done"
        ? "元に戻しました"
        : state === "working"
          ? "復元中…"
          : state === "error"
            ? "復元に失敗しました (再試行)"
            : "この操作を取り消す (バックアップから復元)"}
    </button>
  );
}

interface ChatMessageItemProps {
  message: ChatMessage;
  /** 直近のメッセージだけ出現アニメーションを付ける（履歴全体を動かさない） */
  fresh?: boolean;
  workId: string;
  applyingId: string | null;
  applyingAssistId: string | null;
  onApplySettingPlan: (message: ChatMessage) => void;
  onApplyAssist: (message: ChatMessage) => void;
}

const ChatMessageItem = React.memo(function ChatMessageItem({
  message,
  fresh,
  workId,
  applyingId,
  applyingAssistId,
  onApplySettingPlan,
  onApplyAssist,
}: ChatMessageItemProps) {
  return (
    <article
      className={`chat-history-item ${fresh ? "motion-message " : ""}${message.role === "user" ? "ml-auto max-w-[92%] sm:max-w-[78%]" : "max-w-full sm:max-w-[94%]"}`}
    >
      <p
        className={`mb-1.5 text-[11px] font-semibold tracking-wide ${
          message.role === "user" ? "text-right text-neutral-500" : "text-emerald-400"
        }`}
      >
        {message.role === "user" ? "あなた" : "AIアシスタント"}
      </p>
      <div
        className={`border px-4 py-3.5 text-[15px] leading-[1.85] sm:px-5 ${
          message.role === "user"
            ? "whitespace-pre-wrap border-emerald-800 bg-emerald-950 text-neutral-100 [overflow-wrap:anywhere]"
            : "border-neutral-800 bg-neutral-900 text-neutral-200"
        }`}
      >
        {message.role === "user" ? message.text : <ChatMarkdown text={message.text} />}
      </div>

      {message.settingsApplied && message.settingsApplied.length > 0 && (
        <div className="border-x border-b border-neutral-800 bg-neutral-950 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">
              {message.settingsApplied.some((result) => result.ok) ? "設定に反映しました" : "設定を更新できませんでした"}
            </span>
            <Link href={`/works/${workId}/settings`} className="ml-auto text-[11px] text-emerald-400 hover:underline">
              設定を開く →
            </Link>
          </div>
          <ul className="mt-2 space-y-1.5">
            {message.settingsApplied.map((result, index) => (
              <li key={`${message.id}-${index}`} className="flex gap-2 text-xs">
                <span className={result.ok ? "text-emerald-400" : "text-red-400"}>{result.ok ? "保存" : "失敗"}</span>
                <span className="text-neutral-200">
                  {result.label}
                  {result.detail ? (
                    <span className={result.ok ? "text-neutral-500" : "text-red-300"}>　{result.detail}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {(() => {
            const backupId = message.settingsApplied.find((result) => result.backupId)?.backupId;
            return backupId ? (
              <div className="mt-3">
                <UndoBackupButton workId={workId} backupId={backupId} />
              </div>
            ) : null;
          })()}
        </div>
      )}

      {message.findings && (
        <div className="border-x border-b border-neutral-800 bg-neutral-950 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">確認候補</span>
            <Link
              href={`/works/${workId}?unit=${message.findings.unit.id}`}
              className="ml-auto text-[11px] text-emerald-400 hover:underline"
            >
              本文を開く →
            </Link>
          </div>
          {message.findings.items.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {message.findings.items.slice(0, 8).map((finding) => (
                <li key={finding.id} className="border-l-2 border-emerald-700 pl-3 text-[13px] leading-relaxed">
                  <p className="text-neutral-200">
                    <span className="text-emerald-400">{finding.kind}</span>　{finding.quoteText}
                    {finding.suggestion ? <span className="text-neutral-500"> → {finding.suggestion}</span> : null}
                  </p>
                  <p className="mt-0.5 text-neutral-500">{finding.reason}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      {message.generated && (
        <div className="border-x border-b border-neutral-800 bg-neutral-950 px-4 py-3">
          <p className="whitespace-pre-wrap text-[15px] leading-[1.9] text-neutral-200 [overflow-wrap:anywhere]">{message.generated.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(message.generated!.text)}
              className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
            >
              コピー
            </button>
            <Link
              href={`/works/${workId}?unit=${message.generated.unit.id}`}
              className="border border-emerald-800 px-3 py-1.5 text-xs text-emerald-300 transition-colors hover:bg-emerald-950/50"
            >
              本文を開く
            </Link>
          </div>
        </div>
      )}

      {message.assist && (
        <div className="border-x border-b border-neutral-800 bg-neutral-950 px-4 py-3">
          <p className="whitespace-pre-wrap text-[15px] leading-[1.9] text-neutral-200 [overflow-wrap:anywhere]">{message.assist.text}</p>
          {message.assist.applied ? (
            <p className="mt-3 text-xs text-emerald-300">本文へ適用しました。</p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void onApplyAssist(message)}
                disabled={applyingAssistId === message.id}
                className="bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
              >
                {applyingAssistId === message.id ? "本文へ適用中…" : "この内容を本文へ適用"}
              </button>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(message.assist!.text)}
                className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
              >
                コピー
              </button>
              <Link href={`/works/${workId}?unit=${message.assist.unit.id}`} className="text-xs text-emerald-400 hover:underline">
                本文を開く →
              </Link>
            </div>
          )}
        </div>
      )}

      {message.settingPlan && (
        <div className="border-x border-b border-neutral-800 bg-neutral-950 px-4 py-3">
          <div className="grid gap-2 text-xs sm:grid-cols-4">
            <p className="border border-neutral-800 bg-neutral-900 px-2.5 py-2">
              人物 <b className="text-emerald-300">{message.settingPlan.plan.characters.length}</b>
            </p>
            <p className="border border-neutral-800 bg-neutral-900 px-2.5 py-2">
              世界観 <b className="text-emerald-300">{message.settingPlan.plan.worldTerms.length}</b>
            </p>
            <p className="border border-neutral-800 bg-neutral-900 px-2.5 py-2">
              年表 <b className="text-emerald-300">{message.settingPlan.plan.timeline.length}</b>
            </p>
            <p className="border border-neutral-800 bg-neutral-900 px-2.5 py-2">
              表現 <b className="text-emerald-300">{message.settingPlan.plan.expressions.length}</b>
            </p>
          </div>
          {planCount(message.settingPlan.plan) > 0 && (
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              {message.settingPlan.plan.characters.length > 0 && (
                <p>
                  <span className="text-neutral-500">人物:</span>{" "}
                  {message.settingPlan.plan.characters.map((item) => item.name).join("、")}
                </p>
              )}
              {message.settingPlan.plan.worldTerms.length > 0 && (
                <p>
                  <span className="text-neutral-500">世界観:</span>{" "}
                  {message.settingPlan.plan.worldTerms.map((item) => item.term).join("、")}
                </p>
              )}
              {message.settingPlan.plan.timeline.length > 0 && (
                <p>
                  <span className="text-neutral-500">年表:</span>{" "}
                  {message.settingPlan.plan.timeline.map((item) => item.title).join("、")}
                </p>
              )}
            </div>
          )}
          {message.settingPlan.applied ? (
            <div className="mt-3 border border-emerald-900 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
              保存しました。人物 {message.settingPlan.applied.characters}件、世界観{" "}
              {message.settingPlan.applied.worldTerms}件、年表 {message.settingPlan.applied.timeline}件、表現{" "}
              {message.settingPlan.applied.expressions}件を追加しました。
            </div>
          ) : planCount(message.settingPlan.plan) > 0 ? (
            <button
              type="button"
              onClick={() => void onApplySettingPlan(message)}
              disabled={applyingId === message.id}
              className="mt-3 bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
            >
              {applyingId === message.id ? "設定に保存中…" : "この候補を設定に保存"}
            </button>
          ) : null}
          <Link href={`/works/${workId}/settings`} className="ml-3 text-xs text-emerald-400 hover:underline">
            設定資料を見る →
          </Link>
        </div>
      )}
    </article>
  );
});

/** 履歴の初期表示件数。長文の履歴を全件描画すると低性能端末で入力中の再描画が高コストになる */
const HISTORY_DISPLAY_LIMIT = 20;

export function WorkChat({
  work,
  units,
  characters,
  terms,
  timeline,
  documents,
  initialMessages = [],
}: {
  work: WorkRow;
  units: UnitRow[];
  characters: CharacterRow[];
  terms: WorldTermRow[];
  timeline: TimelinePointRow[];
  documents: SettingDocumentRow[];
  /** DB に保存済みの会話履歴（サーバー側で読み込んで渡す） */
  initialMessages?: ChatMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialMessages.length > 0 ? initialMessages : [welcomeMessage(work.title)],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [providerId, setProviderId] = useState("");
  const [aiMode, setAiMode] = useState<"operator" | "byok">("operator");
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [applyingAssistId, setApplyingAssistId] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const visibleMessages = showAllHistory ? messages : messages.slice(-HISTORY_DISPLAY_LIMIT);
  const hiddenCount = messages.length - visibleMessages.length;
  const router = useRouter();
  const composerRef = useRef<ChatComposerHandle | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { templates, targetTitle } = useMemo(() => getChatTemplates(units), [units]);

  const settingSummary = useMemo(() => {
    const lines: string[] = [];
    lines.push(
      `人物 ${characters.length}人、世界観・用語 ${terms.length}件、年表 ${timeline.length}件、設定資料 ${documents.length}件、話 ${units.length}件が登録されています。`,
    );
    if (characters.length > 0)
      lines.push(
        `人物: ${characters.slice(0, 8).map((item) => item.name).join("、")}${characters.length > 8 ? " ほか" : ""}`,
      );
    if (terms.length > 0)
      lines.push(
        `世界観・用語: ${terms.slice(0, 8).map((item) => item.term).join("、")}${terms.length > 8 ? " ほか" : ""}`,
      );
    if (timeline.length > 0)
      lines.push(
        `年表: ${timeline.slice(0, 5).map((item) => item.title).join("、")}${timeline.length > 5 ? " ほか" : ""}`,
      );
    if (documents.length > 0)
      lines.push(
        `設定資料: ${documents.slice(0, 5).map((item) => item.title).join("、")}${documents.length > 5 ? " ほか" : ""}`,
      );
    return lines.join("\n");
  }, [characters, documents, terms, timeline, units]);

  // DB に履歴が無い場合だけ、旧 localStorage の履歴を引き継ぐ（移行用）
  const migratedRef = useRef(false);
  useEffect(() => {
    if (migratedRef.current) return;
    migratedRef.current = true;
    if (initialMessages.length > 0) return;
    const stored = loadChatHistory(work.id);
    if (stored && stored.some((message) => message.id !== "welcome")) {
      queueMicrotask(() => setMessages(stored));
    }
    // 初回マウント時だけ実行する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 会話履歴が更新されたら DB へ保存する（localStorage は予備の控え）。
  // 初期表示の welcome だけの状態では保存しない（保存済み履歴を上書きしないため）。
  const lastSavedRef = useRef<string | null>(
    initialMessages.length > 0 ? JSON.stringify(initialMessages) : null,
  );
  useEffect(() => {
    if (messages.length === 0) return;
    if (messages.length === 1 && messages[0]?.id === "welcome") return;
    const serialized = JSON.stringify(messages);
    if (serialized === lastSavedRef.current) return;
    saveChatHistory(work.id, messages);
    const timer = setTimeout(() => {
      void fetch(`/api/works/${work.id}/chat-history`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
      })
        .then((res) => {
          if (res.ok) lastSavedRef.current = serialized;
        })
        .catch(() => {
          // 保存に失敗しても会話は続けられる。次の更新で再送される
        });
    }, 600);
    return () => clearTimeout(timer);
  }, [work.id, messages]);

  useEffect(() => {
    // 履歴領域だけを即時スクロールする。scrollIntoView は祖先のスクローラまで巻き込むため使わない。
    // smooth だと長い履歴をアニメーションで描き続け、低性能端末で直後の入力と競合するため即時にする。
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    void (async () => {
      const [providersRes, settingsRes] = await Promise.all([
        fetch("/api/byok/providers?kind=text", { cache: "no-store" }),
        fetch("/api/ai/settings", { cache: "no-store" }),
      ]);
      if (providersRes.ok) {
        const data = (await providersRes.json()) as { providers: ProviderRecord[] };
        setProviders(data.providers);
        const stored = readStoredProviderId();
        if (stored && data.providers.some((p) => p.id === stored)) {
          setProviderId(stored);
        } else if (data.providers[0]) {
          setProviderId((current) => current || data.providers[0]!.id);
        }
      }
      if (settingsRes.ok) {
        const data = (await settingsRes.json()) as { mode: "operator" | "byok" };
        setAiMode(data.mode);
      }
    })();
  }, []);

  const handleClearHistory = useCallback(async (): Promise<void> => {
    if (messages.length <= 1 && messages[0]?.id === "welcome") return;
    if (!(await askConfirm("これまでの会話履歴を消去して、新しい会話を始めますか？", "消去する"))) {
      return;
    }
    clearChatHistory(work.id);
    lastSavedRef.current = null;
    void fetch(`/api/works/${work.id}/chat-history`, { method: "DELETE" }).catch(() => {
      // 消去に失敗した場合は次回表示で履歴が戻る
    });
    setShowAllHistory(false);
    setMessages([welcomeMessage(work.title)]);
  }, [messages, work.id, work.title]);

  const addAssistant = (message: Omit<ChatMessage, "id" | "role">): void => {
    setMessages((current) => [...current, { id: messageId(), role: "assistant", ...message }]);
  };

  const runSettingOrganization = async (message: string): Promise<void> => {
    const memo = settingsMemoFromMessage(message);
    if (memo.length < 3) {
      addAssistant({
        text: "整理するメモも一緒に送ってください。テンプレートの2行目に、人物・場所・出来事などをそのまま貼り付ければ大丈夫です。",
      });
      return;
    }

    const create = await fetch(`/api/works/${work.id}/settings-docs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `チャットメモ ${new Date().toLocaleDateString("ja-JP")}`,
        body: memo,
        sourceName: "AIチャット",
      }),
    });
    const created = (await create.json()) as { document?: SettingDocumentRow; error?: string };
    if (!create.ok || !created.document) throw new Error(created.error ?? "設定メモを保存できませんでした");

    const combined: DistributionPlan = { characters: [], worldTerms: [], timeline: [], expressions: [] };
    let offset = 0;
    const chunkSize = 3000;
    for (;;) {
      const result = (await callAiEndpoint("/api/ai/distribute", {
        workId: work.id,
        documentId: created.document.id,
        providerId: providerId || undefined,
        offset,
        chunkSize,
      })) as { plan?: DistributionPlan; hasMore?: boolean; nextOffset?: number; error?: string };
      if (!result.plan) throw new Error(result.error ?? "設定の整理に失敗しました");
      mergePlan(combined, result.plan);
      if (!result.hasMore || result.nextOffset === undefined) break;
      offset = result.nextOffset;
    }
    addAssistant({
      text:
        planCount(combined) === 0
          ? "メモを読みましたが、人物・世界観・年表・表現集に分けて登録できる項目は見つかりませんでした。設定資料としては保存してあります。"
          : "メモを読み、登録候補に整理しました。内容を確認してから保存してください。重複する項目は保存時に自動で除外されます。",
      settingPlan: { documentId: created.document.id, title: created.document.title, plan: combined },
    });
  };

  const runAction = async (message: string, currentHistory: ChatMessage[]): Promise<void> => {
    const directTarget = findUnit(message, units);
    const recentTarget = directTarget ? null : findRecentUnit(currentHistory, units);
    const target = directTarget ?? recentTarget;

    const isConsistency = /(?:設定|人物|世界観).*(?:照合|矛盾|整合)|(?:照合|矛盾|整合).*(?:設定|人物|世界観)/.test(
      message,
    );
    const isProofread = /校正|誤字|表記(?:を|の)?(?:確認|チェック)|文章(?:を|の)?(?:確認|チェック)/.test(message);
    const isCurrentSettings =
      /(?:今|現在|登録済み).*(?:設定|人物|世界観)|(?:設定|人物|世界観).*(?:一覧|まとめ|確認)/.test(message);
    // 「メモを整理」「資料に振り分け」のような一括整理だけを専用フローへ回す。
    // 「設定に登録して」のような個別の保存依頼は、AIチャット側でそのまま実行する。
    const isSettingOrganization =
      /メモ|資料/.test(message) &&
      /まとめ|整理|振り分け|登録/.test(message) &&
      (!isCurrentSettings || /メモ|資料/.test(message));
    const isGenerate = /続きを|続き(?:を|の)?(?:書|生成)|場面(?:を|の)?(?:書|生成)|(?:書|生成)いて/.test(message);
    const isAssist = /整え|書き換え|言い換え|簡潔|空行|字下げ|行末(?:の)?空白|文末/.test(message);

    if (isSettingOrganization) {
      await runSettingOrganization(message);
      return;
    }
    if (isCurrentSettings && !target) {
      addAssistant({ text: `${settingSummary}\n\n詳しい内容の相談や、設定資料を貼っての整理も続けてできます。` });
      return;
    }
    if ((isProofread || isConsistency || isAssist) && !target) {
      addAssistant({
        text: "対象の話を特定できませんでした。話の番号か登録済みのタイトルを含めて送ってください。",
      });
      return;
    }
    if (target && isConsistency) {
      const data = (await callAiEndpoint("/api/ai/consistency", {
        unitId: target.id,
        providerId: providerId || undefined,
      })) as { findings?: AiFindingRow[]; error?: string };
      const findings = data.findings ?? [];
      addAssistant({
        text: `「${target.title || "(無題)"}」を人物設定と照合しました。${findings.length > 0 ? `${findings.length}件の確認候補があります。` : "明確な矛盾は見つかりませんでした。"}`,
        findings: { unit: target, mode: "consistency", items: findings },
      });
      return;
    }
    if (target && isProofread) {
      const data = (await callAiEndpoint("/api/ai/proofread", {
        unitId: target.id,
        scope: "unit",
        providerId: providerId || undefined,
      })) as { findings?: AiFindingRow[]; error?: string };
      const findings = data.findings ?? [];
      addAssistant({
        text: `「${target.title || "(無題)"}」を校正しました。${findings.length > 0 ? `${findings.length}件の確認候補があります。` : "明確な誤りは見つかりませんでした。"}`,
        findings: { unit: target, mode: "proofread", items: findings },
      });
      return;
    }
    if (target && isAssist) {
      const docResponse = await fetch(`/api/units/${target.id}/doc`, { cache: "no-store" });
      const docData = (await docResponse.json()) as { doc?: { plainText?: string } | null; error?: string };
      if (!docResponse.ok || !docData.doc?.plainText) {
        throw new Error(docData.error ?? "整える本文がありません");
      }
      const instruction = message
        .replace(target.title, "")
        .replace(/第?[0-9一二三四五六七八九十]+(?:話|章|シーン|エピソード)(?:目)?/, "")
        .replace(/^\s*(?:の|を)?/, "")
        .trim();
      const data = (await callAiEndpoint("/api/ai/assist", {
        text: docData.doc.plainText,
        instruction: instruction || "文章を整えて",
        providerId: providerId || undefined,
      })) as { text?: string; changed?: boolean; error?: string };
      if (typeof data.text !== "string") throw new Error(data.error ?? "本文を整えられませんでした");
      addAssistant({
        text:
          data.changed === false
            ? `「${target.title || "(無題)"}」は、指定どおりすでに整っています。`
            : `「${target.title || "(無題)"}」を整えました。内容を確認してから本文へ適用できます。`,
        assist: { unit: target, text: data.text },
      });
      return;
    }
    if (target && isGenerate) {
      const instruction =
        message
          .replace(target.title, "")
          .replace(/第?[0-9一二三四五六七八九十]+(?:話|章|シーン|エピソード)(?:目)?/, "")
          .replace(/(?:の)?(?:続きを|続き(?:を|の)?|場面(?:を|の)?)(?:書いて|書く|生成して|生成)/, "")
          .trim() || "直前の本文から自然につながる続きを書いて";
      const data = (await callAiEndpoint("/api/ai/generate", {
        unitId: target.id,
        instruction,
        mode: "continue",
        length: "normal",
        useContext: true,
        providerId: providerId || undefined,
      })) as { text?: string; error?: string };
      if (!data.text) throw new Error(data.error ?? "本文を生成できませんでした");
      addAssistant({
        text: `「${target.title || "(無題)"}」のために本文案を用意しました。内容を確認して、必要な部分だけ本文へ入れてください。`,
        generated: { unit: target, text: data.text },
      });
      return;
    }

    // 特定のユニット指定がない一般的な会話や相談は、会話履歴を添えてチャット API へ送る
    const historyPayload = buildHistoryPayload(currentHistory.slice(0, -1));
    const data = (await callAiEndpoint("/api/ai/chat", {
      workId: work.id,
      message,
      history: historyPayload,
      providerId: providerId || undefined,
    })) as { text?: string; error?: string; actions?: ChatActionResult[] };
    if (!data.text) throw new Error(data.error ?? "AIから回答を取得できませんでした");
    addAssistant({ text: data.text, settingsApplied: data.actions });
    // 人物・用語・年表などが更新されたら、画面上の一覧と件数も読み直す
    if (data.actions?.some((action) => action.ok)) router.refresh();
  };

  const handleSend = async (message: string): Promise<void> => {
    if (loading) return;
    if (aiMode === "byok" && providers.length === 0) {
      setError("BYOK のAIプロバイダーが未設定です。AI設定で追加してください。");
      return;
    }
    const userMsg: ChatMessage = { id: messageId(), role: "user", text: message };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setError(null);
    setLoading(true);
    try {
      await runAction(message, nextHistory);
    } catch (reason) {
      setError((reason as Error).message);
      addAssistant({ text: "処理を完了できませんでした。AI設定や入力内容を確認して、もう一度送ってください。" });
    } finally {
      setLoading(false);
    }
  };

  const applySettingPlan = useCallback(
    async (message: ChatMessage): Promise<void> => {
      const settingPlan = message.settingPlan;
      if (!settingPlan || settingPlan.applied) return;
      setApplyingId(message.id);
      setError(null);
      try {
        const response = await fetch("/api/ai/distribute/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workId: work.id, documentId: settingPlan.documentId, plan: settingPlan.plan }),
        });
        const data = (await response.json()) as { counts?: DistributionCounts; error?: string };
        if (!response.ok || !data.counts) throw new Error(data.error ?? "設定を保存できませんでした");
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id && item.settingPlan
              ? { ...item, settingPlan: { ...item.settingPlan, applied: data.counts } }
              : item,
          ),
        );
      } catch (reason) {
        setError((reason as Error).message);
      } finally {
        setApplyingId(null);
      }
    },
    [work.id],
  );

  const applyAssist = useCallback(async (message: ChatMessage): Promise<void> => {
    const assist = message.assist;
    if (!assist || assist.applied) return;
    setApplyingAssistId(message.id);
    setError(null);
    try {
      const response = await fetch(`/api/units/${assist.unit.id}/doc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docJson: plainTextToDocJson(assist.text), reason: "ai_adopt" }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "本文を更新できませんでした");
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id && item.assist ? { ...item, assist: { ...item.assist, applied: true } } : item,
        ),
      );
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setApplyingAssistId(null);
    }
  }, []);

  return (
    <section className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col pb-4">
      <div className="shrink-0 border-x border-t border-neutral-800 bg-neutral-900 px-5 py-5 sm:px-7">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-emerald-400">AI WORKSPACE</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">AIと一緒に、作品を進める</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
          校正、続きを書く、設定の保存・更新、設定メモの整理まで。やりたいことを普通の言葉で送ってください。
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {templates.map((template) => (
              <button
                key={template.label}
                type="button"
                onClick={() => composerRef.current?.setDraft(template.text)}
                className="border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300"
              >
                {template.label}
              </button>
            ))}
          </div>
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              className="text-xs text-neutral-500 transition-colors hover:text-neutral-300 hover:underline"
              title="これまでの会話履歴を消去して新しく始めます"
            >
              会話をリセット
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto border border-neutral-800 bg-neutral-950 px-3 py-5 sm:px-7"
      >
        <div className="space-y-6">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllHistory(true)}
              className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-400 transition-colors hover:border-emerald-600 hover:text-emerald-300"
            >
              以前の履歴を表示（残り {hiddenCount} 件）
            </button>
          )}
          {visibleMessages.map((message, index) => (
            <ChatMessageItem
              key={message.id}
              message={message}
              fresh={index >= visibleMessages.length - 1}
              workId={work.id}
              applyingId={applyingId}
              applyingAssistId={applyingAssistId}
              onApplySettingPlan={applySettingPlan}
              onApplyAssist={applyAssist}
            />
          ))}
          {loading && (
            <div className="max-w-full sm:max-w-[94%]">
              <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-emerald-400">AIアシスタント</p>
              <div className="motion-message flex items-center gap-2.5 border border-neutral-800 bg-neutral-900 px-4 py-3.5 text-[15px] text-neutral-500">
                <span className="motion-typing text-emerald-400" aria-hidden>
                  <span />
                  <span />
                  <span />
                </span>
                考えています…
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <p className="shrink-0 border-x border-b border-red-900/50 bg-red-950/30 px-4 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      <ChatComposer
        ref={composerRef}
        loading={loading}
        placeholder={getChatPlaceholder(targetTitle)}
        onSend={(text) => void handleSend(text)}
      />
    </section>
  );
}
