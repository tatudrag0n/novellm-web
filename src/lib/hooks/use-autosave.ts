"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * 設定系画面の自動保存。
 *
 * - 入力が止まって 1500ms で保存する(デバウンス)
 * - 保存中に次の入力が来ても、最終的に最新の値が保存される
 * - 同じ値は再保存しない
 * - 失敗したら日本語で表示し、次の入力で再試行する
 * - アンマウント / タブ非表示 / beforeunload では保留中の変更を即時保存する
 *
 * React に依存しない中核部分は {@link createAutosaveEngine} として切り出してある。
 */

/** 自動保存の状態 */
export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

export interface AutosaveState {
  status: AutosaveStatus;
  /** 直近の保存が完了した時刻(epoch ms) */
  savedAt: number | null;
  /** 直近の保存失敗の理由(日本語) */
  error: string | null;
  /** 手動保存で保存されたか(表示文言の出し分けに使う) */
  manual: boolean;
}

/** 既定のデバウンス時間(ms) */
export const DEFAULT_AUTOSAVE_DELAY_MS = 1500;

/** 保存失敗時の既定メッセージ */
export const AUTOSAVE_ERROR_MESSAGE = "自動保存に失敗しました";

export interface AutosaveSaveOptions {
  /** タブ非表示・ページ離脱時の保存では true(fetch の keepalive に使う) */
  keepalive: boolean;
}

export interface AutosaveEngineOptions<T> {
  /** 実際の保存処理。値と keepalive 指定を受け取る */
  save: (value: T, options: AutosaveSaveOptions) => Promise<void>;
  delayMs?: number;
  /** 値の比較に使うキー変換(既定は JSON.stringify) */
  serialize?: (value: T) => string;
  onChange?: (state: AutosaveState) => void;
  now?: () => number;
}

export interface AutosaveEngine<T> {
  /** 入力変更を通知する(デバウンスして保存する) */
  change(value: T): void;
  /** 保存済みの基準値として取り込む(保存はしない) */
  sync(value: T): void;
  /** 手動保存が成功したときに呼ぶ(基準値を更新して「保存しました」を表示) */
  markSaved(value?: T): void;
  /** 保留中の変更を即時保存する */
  flush(options?: { keepalive?: boolean }): Promise<void>;
  /** 予約済みのタイマーを取り消す */
  cancel(): void;
  /** 保存関数を差し替える(レンダーごとに作り直される保存処理を最新に保つ) */
  setSave(save: (value: T, options: AutosaveSaveOptions) => Promise<void>): void;
  getState(): AutosaveState;
  isDirty(): boolean;
  dispose(): void;
}

const INITIAL_STATE: AutosaveState = {
  status: "idle",
  savedAt: null,
  error: null,
  manual: false,
};

function defaultSerialize<T>(value: T): string {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message !== "") return error.message;
  if (typeof error === "string" && error !== "") return error;
  return "通信エラー";
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}

/** "12:34" 形式(ローカル時刻) */
export function formatSavedAt(epochMs: number): string {
  const date = new Date(epochMs);
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** 画面に出す文言。空文字なら非表示 */
export function formatAutosaveLabel(state: AutosaveState): string {
  if (state.status === "saving") return "保存中…";
  if (state.status === "error") {
    return `${AUTOSAVE_ERROR_MESSAGE}(${state.error ?? "通信エラー"})`;
  }
  if (state.status === "saved" && state.savedAt !== null) {
    const time = formatSavedAt(state.savedAt);
    return state.manual ? `保存しました ${time}` : `自動保存済み ${time}`;
  }
  return "";
}

/**
 * React に依存しない自動保存の状態機械。
 * テストからタイマーと時計を差し替えられるようにしてある。
 */
export function createAutosaveEngine<T>(options: AutosaveEngineOptions<T>): AutosaveEngine<T> {
  const delayMs = options.delayMs ?? DEFAULT_AUTOSAVE_DELAY_MS;
  const serialize = options.serialize ?? defaultSerialize;
  const now = options.now ?? (() => Date.now());

  let state: AutosaveState = { ...INITIAL_STATE };
  let saveFn = options.save;
  let latest: T | undefined;
  let latestKey = "";
  let savedKey = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let disposed = false;
  /** 対象項目が切り替わったら増やす。古い保存結果を捨てるために使う */
  let generation = 0;

  const emit = (): void => {
    options.onChange?.({ ...state });
  };

  const setState = (patch: Partial<AutosaveState>): void => {
    state = { ...state, ...patch };
    emit();
  };

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const isDirty = (): boolean => latestKey !== savedKey;

  /** デバウンスを張り直す */
  const schedule = (): void => {
    if (disposed) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void runNow(false);
    }, delayMs);
  };

  /** いま保存する */
  const runNow = (keepalive: boolean): Promise<void> => {
    if (disposed) return Promise.resolve();
    clearTimer();
    if (running) {
      // 進行中の保存が終わってから、最新値で保存し直す(失敗時は再試行しない)
      return running.then(() => {
        if (disposed || state.status === "error") return;
        return runNow(keepalive);
      });
    }
    if (!isDirty()) return Promise.resolve();

    const value = latest as T;
    const key = latestKey;
    const gen = generation;
    setState({ status: "saving", error: null, manual: false });

    const task = (async (): Promise<void> => {
      try {
        // 同期的に throw する保存関数でも running の後始末が壊れないようにする
        await Promise.resolve().then(() => saveFn(value, { keepalive }));
      } catch (error) {
        if (!disposed && generation === gen) {
          setState({ status: "error", error: toErrorMessage(error), manual: false });
        }
        return;
      } finally {
        running = null;
      }
      // 保存中に別の項目へ切り替わっていたら、この結果は捨てる
      if (disposed || generation !== gen) return;
      savedKey = key;
      setState({ status: "saved", savedAt: now(), error: null, manual: false });
      // 保存中に新しい入力が来ていたら、もう一度デバウンスして保存する
      if (isDirty()) schedule();
    })();

    running = task;
    return task;
  };

  return {
    change(next: T): void {
      latest = next;
      latestKey = serialize(next);
      if (disposed) return;
      if (!isDirty()) {
        // 保存済みの値に戻っただけなら何もしない
        clearTimer();
        if (state.status === "saving" || state.status === "error") {
          setState({
            status: state.savedAt === null ? "idle" : "saved",
            error: null,
          });
        }
        return;
      }
      if (state.status === "error") setState({ status: "idle", error: null });
      schedule();
    },

    sync(next: T): void {
      const hadPending = isDirty();
      latest = next;
      latestKey = serialize(next);
      savedKey = latestKey;
      clearTimer();
      generation += 1;
      if (hadPending || state.status === "saving" || state.status === "error") {
        setState({ status: "idle", error: null, manual: false });
      }
    },

    markSaved(next?: T): void {
      if (disposed) return;
      if (next !== undefined) {
        latest = next;
        latestKey = serialize(next);
      }
      savedKey = latestKey;
      clearTimer();
      setState({ status: "saved", savedAt: now(), error: null, manual: true });
    },

    flush(flushOptions?: { keepalive?: boolean }): Promise<void> {
      return runNow(flushOptions?.keepalive ?? false);
    },

    cancel(): void {
      clearTimer();
    },

    setSave(next): void {
      saveFn = next;
    },

    getState(): AutosaveState {
      return { ...state };
    },

    isDirty,

    dispose(): void {
      disposed = true;
      clearTimer();
    },
  };
}

export interface UseAutosaveOptions<T> {
  /** 現在の入力値 */
  value: T;
  /** 自動保存してよいか(新規作成中・バリデーションエラー中は false) */
  enabled: boolean;
  /** 対象項目の id。変わったら保存済みの基準を取り直す */
  itemId?: string | null;
  save: (value: T, options: AutosaveSaveOptions) => Promise<void>;
  delayMs?: number;
  serialize?: (value: T) => string;
}

export interface UseAutosaveResult<T> {
  status: AutosaveStatus;
  savedAt: number | null;
  error: string | null;
  /** 画面に出す文言(空文字なら非表示) */
  label: string;
  /** 手動保存が成功したときに呼ぶ */
  markSaved: (value?: T) => void;
  /** 保留中の変更を即時保存する */
  flush: (options?: { keepalive?: boolean }) => Promise<void>;
  isDirty: () => boolean;
}

/**
 * 自動保存フック。
 *
 * ```tsx
 * const autosave = useAutosave({
 *   value: form,
 *   enabled: form !== null && form.id !== null && form.name.trim() !== "",
 *   itemId: form?.id ?? null,
 *   save: async (value, { keepalive }) => { await persist(value, keepalive); },
 * });
 * ```
 */
export function useAutosave<T>(options: UseAutosaveOptions<T>): UseAutosaveResult<T> {
  const { value, enabled, itemId = null, save, delayMs, serialize } = options;

  const [state, setState] = useState<AutosaveState>(INITIAL_STATE);

  const engine = useMemo(
    () =>
      createAutosaveEngine<T>({
        delayMs,
        serialize,
        save: () => Promise.resolve(),
        onChange: setState,
      }),
    [delayMs, serialize],
  );

  // 保存関数は毎レンダー作り直されることがあるので、最新のものを engine に渡す
  useEffect(() => {
    engine.setSave(save);
  }, [engine, save]);

  const prevEnabled = useRef(false);
  const prevItemId = useRef<string | null>(null);

  // 入力値の変化を通知する。項目を開いた直後・切り替えた直後は基準値だけ取り込む
  useEffect(() => {
    if (!enabled) {
      prevEnabled.current = false;
      prevItemId.current = null;
      return;
    }
    const reset = !prevEnabled.current || prevItemId.current !== itemId;
    prevEnabled.current = true;
    prevItemId.current = itemId;
    if (reset) {
      // 直前の項目に未保存の変更があれば先に送ってから切り替える
      if (engine.isDirty()) void engine.flush();
      engine.sync(value);
    } else {
      engine.change(value);
    }
  }, [engine, enabled, itemId, value]);

  // タブ非表示・ページ離脱では保留中の変更を keepalive 付きで送る
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const flushKeepalive = (): void => {
      void engine.flush({ keepalive: true });
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") flushKeepalive();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", flushKeepalive);
    window.addEventListener("pagehide", flushKeepalive);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", flushKeepalive);
      window.removeEventListener("pagehide", flushKeepalive);
    };
  }, [engine]);

  // アンマウント時も保留分を送っておく
  useEffect(() => {
    const current = engine;
    return () => {
      void current.flush({ keepalive: true });
    };
  }, [engine]);

  const markSaved = (next?: T): void => engine.markSaved(next);

  return {
    status: state.status,
    savedAt: state.savedAt,
    error: state.error,
    label: formatAutosaveLabel(state),
    markSaved,
    flush: (flushOptions) => engine.flush(flushOptions),
    isDirty: () => engine.isDirty(),
  };
}
