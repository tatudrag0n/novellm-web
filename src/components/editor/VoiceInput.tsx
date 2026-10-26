"use client";

import Link from "next/link";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";

interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  isFinal: boolean;
  0: SpeechAlternative;
}
interface SpeechResultList {
  length: number;
  [index: number]: SpeechResult;
}
interface SpeechEvent {
  resultIndex: number;
  results: SpeechResultList;
}
interface SpeechErrorEvent {
  error: string;
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceInput({
  editor,
  enabled,
}: {
  editor: Editor | null;
  enabled: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<RecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recRef.current?.abort();
    };
  }, []);

  if (!enabled) {
    return (
      <Link
        href="/settings/billing"
        className="rounded px-2 py-1 text-xs text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-neutral-300"
        title="音声入力は Light プラン以上で利用できます"
      >
        音声入力 🔒
      </Link>
    );
  }

  const toggle = (): void => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setError("このブラウザは音声入力に対応していません(Chrome / Edge / Safari)");
      return;
    }
    if (!editor) return;
    const rec = new Ctor();
    rec.lang = "ja-JP";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
      }
      if (finalText !== "") {
        editor.chain().focus().insertContent(finalText).run();
      }
    };
    rec.onerror = (event) => {
      setError(
        event.error === "not-allowed"
          ? "マイクの使用が許可されていません"
          : "音声入力を開始できませんでした",
      );
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setError(null);
    try {
      rec.start();
      setListening(true);
    } catch {
      setError("音声入力を開始できませんでした");
    }
  };

  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        onClick={toggle}
        className={`rounded px-2 py-1 text-xs transition-colors ${
          listening
            ? "bg-red-950/60 text-red-300"
            : "text-neutral-300 hover:bg-neutral-800"
        }`}
        title="音声で本文を入力(日本語)"
      >
        {listening ? "■ 停止" : "🎤 音声入力"}
      </button>
      {listening && <span className="text-[10px] text-emerald-400">聞き取り中…</span>}
      {error && <span className="text-[10px] text-red-400">{error}</span>}
    </span>
  );
}
