"use client";

import { askConfirm } from "@/components/ui/AppDialog";

import { useEffect, useRef, useState } from "react";
import type { WorkImageRow } from "@/lib/images/store";

export function CoverManager({
  workId,
  initialCover,
}: {
  workId: string;
  initialCover: WorkImageRow | null;
}) {
  const [cover, setCover] = useState<WorkImageRow | null>(initialCover);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const generate = async (): Promise<void> => {
    const controller = new AbortController();
    abortRef.current = controller;
    cancelledRef.current = false;
    setBusy(true);
    setError(null);
    setStartedAt(Date.now());
    setElapsed(0);
    const timer = setTimeout(() => controller.abort(), 240_000);
    try {
      const res = await fetch("/api/ai/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, kind: "cover" }),
        signal: controller.signal,
      });
      const data = (await res.json()) as { image?: WorkImageRow; error?: string };
      if (!res.ok || !data.image) throw new Error(data.error ?? "表紙を生成できませんでした");
      setCover(data.image);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setError(cancelledRef.current ? "中止しました" : "画像生成がタイムアウトしました");
      } else {
        setError((e as Error).message);
      }
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
      setBusy(false);
      setStartedAt(null);
      setElapsed(0);
    }
  };

  const remove = async (): Promise<void> => {
    if (!cover) return;
    if (!(await askConfirm("表紙画像を削除しますか?", "削除する"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/images/${cover.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      setCover(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div className="overflow-hidden border border-neutral-800 bg-neutral-900/60">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover.url}
            alt="表紙"
            className="h-auto w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[2/3] items-center justify-center px-6 text-center text-xs text-neutral-500">
            まだ表紙がありません。作品の人物・世界観から AI で生成できます。
          </div>
        )}
      </div>

      <div className="space-y-3">
        <section className="border border-neutral-800 bg-neutral-900/60 p-4">
          <h2 className="text-sm font-semibold">表紙絵を生成</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
            作品のタイトル・人物設定・世界観を読み取り、表紙用のプロンプトを作ってから画像を生成します。
            同じ作品の表紙は置き換わります。
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void generate()}
              disabled={busy}
              className="bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500"
            >
              {busy ? "生成中…" : cover ? "表紙を作り直す" : "AIで表紙を生成"}
            </button>
            {startedAt !== null && (
              <>
                <span className="tabular-nums text-[10px] text-neutral-500">
                  {elapsed} 秒経過
                </span>
                <button
                  type="button"
                  onClick={() => {
                    cancelledRef.current = true;
                    abortRef.current?.abort();
                  }}
                  className="bg-neutral-800 px-2 py-1 text-[10px] text-neutral-300 transition-colors hover:bg-neutral-700"
                >
                  中止
                </button>
              </>
            )}
            {cover && (
              <button
                type="button"
                onClick={() => void remove()}
                disabled={busy}
                className="ml-auto px-2 py-1 text-[10px] text-red-400 transition-colors hover:bg-red-950/40 disabled:text-neutral-500"
              >
                削除
              </button>
            )}
          </div>
          <p className="mt-2 text-[10px] text-neutral-500">
            画像生成には「画像」用のプロバイダーが必要です(AI設定で追加)。
          </p>
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
        </section>

        {cover?.prompt && (
          <section className="border border-neutral-800 bg-neutral-900/40 p-3">
            <h3 className="text-[11px] font-semibold text-neutral-300">生成に使ったプロンプト</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">{cover.prompt}</p>
          </section>
        )}
      </div>
    </div>
  );
}
