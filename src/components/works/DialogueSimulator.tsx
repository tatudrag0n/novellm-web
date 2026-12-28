"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import Link from "next/link";
import { useMemo, useState } from "react";
import { callAiEndpoint } from "@/lib/ai/client-executor";
import type { CharacterRow } from "@/lib/characters/types";
import type { DialogueLine, DialogueSession } from "@/lib/dialogue/store";

const SPEAKER_COLORS = [
  "bg-emerald-500",
  "bg-sky-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-violet-500",
  "bg-teal-500",
];

interface GenerateResponse {
  session: DialogueSession;
  addedLines: DialogueLine[];
  provider: string;
  model: string;
}

function sessionToText(session: DialogueSession): string {
  return session.lines
    .map((line) => (line.speakerId ? `${line.name}：${line.text}` : line.text))
    .join("\n");
}

export function DialogueSimulator({
  workId,
  characters,
  initialSessions,
}: {
  workId: string;
  characters: CharacterRow[];
  initialSessions: DialogueSession[];
}) {
  const [sessions, setSessions] = useState<DialogueSession[]>(initialSessions);
  const [current, setCurrent] = useState<DialogueSession | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [situation, setSituation] = useState("");
  const [goal, setGoal] = useState("");
  const [turns, setTurns] = useState(10);
  const [direction, setDirection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const colorBySpeaker = useMemo(() => {
    const map = new Map<string, string>();
    characters.forEach((character, index) => {
      map.set(character.id, SPEAKER_COLORS[index % SPEAKER_COLORS.length]);
    });
    return map;
  }, [characters]);

  const toggleCharacter = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(-6),
    );
  };

  const openSession = (session: DialogueSession) => {
    setCurrent(session);
    setSelectedIds(session.characterIds);
    setSituation(session.situation);
    setDirection("");
    setError(null);
    setNotice(null);
  };

  const startNew = () => {
    setCurrent(null);
    setDirection("");
    setError(null);
    setNotice(null);
  };

  const generate = async (continuing: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const composedSituation =
        goal.trim() === "" ? situation : `${situation}\n目的: ${goal.trim()}`;
      const result = await callAiEndpoint<GenerateResponse>(`/api/works/${workId}/dialogue`, {
        characterIds: continuing && current ? current.characterIds : selectedIds,
        situation: continuing && current ? current.situation : composedSituation,
        turns,
        direction: continuing ? direction || undefined : undefined,
        sessionId: continuing && current ? current.id : undefined,
      });
      setCurrent(result.session);
      setSessions((prev) => [
        result.session,
        ...prev.filter((session) => session.id !== result.session.id),
      ]);
      setDirection("");
      setNotice(`${result.provider}（${result.model}）で ${result.addedLines.length} 発言を生成しました`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveAsDocument = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/works/${workId}/dialogue/${current.id}/document`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "保存に失敗しました");
      setNotice("設定資料として保存しました（設定・素材の管理から確認できます）");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copyText = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(sessionToText(current));
      setNotice("セリフをテキストとしてコピーしました");
    } catch {
      setError("コピーに失敗しました");
    }
  };

  const removeSession = async (session: DialogueSession) => {
    if (!(await askConfirm(`セッション「${session.title}」を削除しますか?`, "削除する"))) return;
    const res = await fetch(`/api/works/${workId}/dialogue/${session.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("削除に失敗しました");
      return;
    }
    setSessions((prev) => prev.filter((item) => item.id !== session.id));
    if (current?.id === session.id) startNew();
  };

  if (characters.length < 2) {
    return (
      <div className="border border-dashed border-neutral-700 px-6 py-10 text-center">
        <p className="text-sm text-neutral-300">対話には人物が2人以上必要です。</p>
        <p className="mt-1 text-xs text-neutral-500">
          現在 {characters.length} 人が登録されています。人物を追加してから使えます。
        </p>
        <Link
          href={`/works/${workId}/characters`}
          className="mt-4 inline-block bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
        >
          人物を追加する
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-4">
        <section className="border border-neutral-800 bg-neutral-900/60 p-3">
          <h2 className="text-xs font-semibold text-neutral-200">過去のセッション</h2>
          <button
            type="button"
            onClick={startNew}
            className="mt-2 w-full bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            新しい対話をはじめる
          </button>
          <ul className="mt-2 space-y-1">
            {sessions.map((session) => (
              <li key={session.id} className="flex items-stretch gap-1">
                <button
                  type="button"
                  onClick={() => openSession(session)}
                  className={`min-w-0 flex-1 px-2 py-1.5 text-left text-xs transition-colors ${
                    current?.id === session.id
                      ? "bg-emerald-950 font-medium text-emerald-300"
                      : "text-neutral-300 hover:bg-neutral-800"
                  }`}
                >
                  <span className="block truncate">{session.title || "（無題）"}</span>
                  <span className="block text-[10px] text-neutral-500">
                    {session.lines.length} 発言 ・{" "}
                    {new Date(session.updatedAt).toLocaleDateString("ja-JP")}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void removeSession(session)}
                  className="px-2 py-2 text-[10px] text-neutral-500 transition-colors hover:text-rose-300"
                  aria-label="セッションを削除"
                >
                  削除
                </button>
              </li>
            ))}
            {sessions.length === 0 && (
              <li className="px-2 py-1.5 text-[11px] text-neutral-500">まだありません</li>
            )}
          </ul>
        </section>
      </aside>

      <div className="min-w-0 space-y-4">
        <section className="border border-neutral-800 bg-neutral-900/60 p-4">
          <h2 className="text-xs font-semibold text-neutral-200">
            登場人物（2〜6人{current ? "・このセッションでは固定" : ""}）
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {characters.map((character) => {
              const active = (current ? current.characterIds : selectedIds).includes(
                character.id,
              );
              return (
                <button
                  key={character.id}
                  type="button"
                  disabled={Boolean(current)}
                  onClick={() => toggleCharacter(character.id)}
                  className={`flex items-center gap-1.5 border px-2.5 py-1.5 text-xs transition-colors ${
                    active
                      ? "border-emerald-700 bg-emerald-950 font-medium text-emerald-300"
                      : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                  } ${current ? "cursor-default" : ""}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${colorBySpeaker.get(character.id)}`}
                  />
                  {character.name}
                  {character.role && (
                    <span className="text-[10px] text-neutral-500">{character.role}</span>
                  )}
                </button>
              );
            })}
          </div>

          <label className="mt-4 block text-xs font-semibold text-neutral-200">
            シチュエーション
          </label>
          <textarea
            value={current ? current.situation : situation}
            disabled={Boolean(current)}
            onChange={(e) => setSituation(e.target.value)}
            rows={3}
            placeholder="例: 任務帰りの酒場。拾った財宝の分け前について、表向きは穏やかに、腹の内では牽制し合っている"
            className="mt-1 w-full border border-neutral-700 bg-neutral-900 px-3 py-2 text-base text-neutral-100 placeholder:text-neutral-500 focus:border-emerald-600 focus:outline-none disabled:opacity-70"
          />
          {!current && (
            <input
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="この会話の目的・終わり方（任意）: 例 相手から行き先を聞き出す / 最後は決裂する"
              className="mt-2 w-full border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-emerald-600 focus:outline-none"
            />
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="text-xs text-neutral-400">
              発言数{" "}
              <select
                value={turns}
                onChange={(e) => setTurns(Number(e.target.value))}
                className="border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 focus:border-emerald-600 focus:outline-none"
              >
                {[5, 10, 15, 20, 30].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            {!current ? (
              <button
                type="button"
                disabled={busy || selectedIds.length < 2 || situation.trim() === ""}
                onClick={() => void generate(false)}
                className="bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? "生成中…" : "対話を生成する"}
              </button>
            ) : (
              <>
                <input
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  placeholder="続きへの指示（任意）: 例 ここで正体がばれそうになる"
                  className="min-w-0 flex-1 border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void generate(true)}
                  className="bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? "生成中…" : "続きを生成する"}
                </button>
              </>
            )}
          </div>
          {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
          {notice && <p className="mt-2 text-xs text-emerald-300">{notice}</p>}
        </section>

        <section className="border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-semibold text-neutral-200">
              {current ? current.title : "対話ログ"}
            </h2>
            {current && (
              <div className="ml-auto flex gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText()}
                  className="border border-neutral-700 px-2.5 py-1.5 text-[11px] text-neutral-300 transition-colors hover:border-neutral-500"
                >
                  テキストをコピー
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveAsDocument()}
                  className="border border-neutral-700 px-2.5 py-1.5 text-[11px] text-neutral-300 transition-colors hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-40"
                >
                  設定資料として保存
                </button>
              </div>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
            ※ 対話シミュレーションは非正史の素材です。本文の設定として確定した内容ではありません。
            使えるセリフは行ごとにコピーして取り込めます。
          </p>
          {current && current.lines.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {current.lines.map((line, index) =>
                line.speakerId ? (
                  <div key={index} className="flex gap-2.5">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${colorBySpeaker.get(line.speakerId) ?? "bg-neutral-500"}`}
                    />
                    <div className="group min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-[11px] font-semibold text-neutral-300">
                        {line.name}
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(`${line.name}：${line.text}`)
                              .then(() => setNotice("1行コピーしました"))
                              .catch(() => setError("コピーに失敗しました"));
                          }}
                          className="text-[10px] font-normal text-neutral-500 opacity-0 transition-opacity hover:text-emerald-300 group-hover:opacity-100"
                        >
                          コピー
                        </button>
                      </p>
                      <p className="text-sm leading-relaxed text-neutral-100">{line.text}</p>
                    </div>
                  </div>
                ) : (
                  <p key={index} className="py-0.5 text-center text-xs italic text-neutral-500">
                    {line.text}
                  </p>
                ),
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-neutral-500">
              人物を2人以上選んでシチュエーションを書き、「対話を生成する」を押すと
              ここに会話が表示されます。生成には AI設定で使えるプロバイダーが必要です。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
