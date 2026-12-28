"use client";

/**
 * prompt() / confirm() の代替モーダル。
 *
 * Electron・Android/iOS WebView では window.prompt が使えない（または未実装）環境が
 * あるため、アプリ版でも同じコンポーネントが動くよう自前モーダルに置き換える。
 * Web版でも AppDialogHost をルートに置けば同じ見た目で動く。
 * ホスト未配置の環境では従来のネイティブダイアログへフォールバックする。
 */
import { useEffect, useRef, useState } from "react";

interface DialogRequest {
  kind: "confirm" | "text";
  title: string;
  message?: string;
  initial?: string;
  okLabel: string;
  resolve: (value: boolean | string | null) => void;
}

let hostHandler: ((req: DialogRequest) => void) | null = null;

export function askConfirm(message: string, okLabel = "OK"): Promise<boolean> {
  if (!hostHandler) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => {
    hostHandler?.({
      kind: "confirm",
      title: "確認",
      message,
      okLabel,
      resolve: (v) => resolve(v === true),
    });
  });
}

export function askText(
  title: string,
  initial = "",
  okLabel = "OK",
): Promise<string | null> {
  if (!hostHandler) return Promise.resolve(window.prompt(title, initial));
  return new Promise((resolve) => {
    hostHandler?.({
      kind: "text",
      title,
      initial,
      okLabel,
      resolve: (v) => resolve(typeof v === "string" ? v : null),
    });
  });
}

export function AppDialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    hostHandler = (next) => {
      setValue(next.initial ?? "");
      setReq(next);
    };
    return () => {
      hostHandler = null;
    };
  }, []);

  useEffect(() => {
    if (req?.kind === "text") {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [req]);

  if (!req) return null;

  const close = (result: boolean | string | null) => {
    req.resolve(result);
    setReq(null);
  };
  const ok = () => close(req.kind === "text" ? value : true);
  const cancel = () => close(req.kind === "text" ? null : false);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={req.title}
      onClick={cancel}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      <div
        className="w-full max-w-sm border border-neutral-700 bg-neutral-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold text-neutral-100">{req.title}</h3>
        {req.message && (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">
            {req.message}
          </p>
        )}
        {req.kind === "text" && (
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) ok();
              if (e.key === "Escape") cancel();
            }}
            className="mt-3 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-sm text-neutral-100 outline-none focus:border-emerald-600"
          />
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            className="border border-neutral-700 px-3.5 py-1.5 text-xs text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={ok}
            className="bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
          >
            {req.okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
