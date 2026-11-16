import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAutosaveEngine,
  DEFAULT_AUTOSAVE_DELAY_MS,
  formatAutosaveLabel,
  type AutosaveState,
} from "./use-autosave";

function createDeferred(): {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
} {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const FIXED_NOW = new Date(2026, 0, 1, 12, 34, 0).getTime();

/** 保存呼び出しを記録する保存関数を作る */
function createRecorder(options: { manual?: boolean } = {}) {
  const calls: { value: string; keepalive: boolean }[] = [];
  const save = async (
    value: string,
    saveOptions: { keepalive: boolean },
  ): Promise<void> => {
    calls.push({ value, keepalive: saveOptions.keepalive });
  };
  return { calls, save, manual: options.manual ?? false };
}

function setup(recorder: ReturnType<typeof createRecorder>) {
  const states: AutosaveState[] = [];
  const engine = createAutosaveEngine<string>({
    save: recorder.save,
    delayMs: 1500,
    now: () => FIXED_NOW,
    onChange: (state) => states.push(state),
  });
  return { engine, states };
}

describe("createAutosaveEngine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("入力が止まってから 1500ms 後に保存する", async () => {
    const recorder = createRecorder();
    const { engine, states } = setup(recorder);

    engine.change("A");
    expect(recorder.calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DELAY_MS - 1);
    expect(recorder.calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(recorder.calls).toEqual([{ value: "A", keepalive: false }]);
    expect(states.at(-1)?.status).toBe("saved");
  });

  it("連続入力では最後の値だけを保存する", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("あ");
    await vi.advanceTimersByTimeAsync(500);
    engine.change("あい");
    await vi.advanceTimersByTimeAsync(500);
    engine.change("あいう");
    await vi.advanceTimersByTimeAsync(1500);

    expect(recorder.calls).toEqual([{ value: "あいう", keepalive: false }]);
  });

  it("同じ値は再保存しない", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("A");
    await vi.advanceTimersByTimeAsync(1500);
    expect(recorder.calls).toHaveLength(1);

    engine.change("A");
    await vi.advanceTimersByTimeAsync(1500);
    expect(recorder.calls).toHaveLength(1);
  });

  it("flush は保留分を即時保存する(タイマーは残らない)", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("すぐ保存");
    await engine.flush();
    expect(recorder.calls).toEqual([{ value: "すぐ保存", keepalive: false }]);

    await vi.advanceTimersByTimeAsync(5000);
    expect(recorder.calls).toHaveLength(1);
  });

  it("flush({keepalive:true}) は keepalive 付きで保存する", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("離脱時");
    await engine.flush({ keepalive: true });
    expect(recorder.calls).toEqual([{ value: "離脱時", keepalive: true }]);
  });

  it("保存中に入力があっても最新の値が最終的に保存される", async () => {
    const pending: ReturnType<typeof createDeferred>[] = [];
    const calls: string[] = [];
    const engine = createAutosaveEngine<string>({
      delayMs: 1500,
      save: (value) => {
        calls.push(value);
        const deferred = createDeferred();
        pending.push(deferred);
        return deferred.promise;
      },
    });

    engine.change("A");
    await vi.advanceTimersByTimeAsync(1500);
    expect(calls).toEqual(["A"]);

    // 1 回目の保存が終わる前に入力する
    engine.change("A→B");
    pending[0]?.resolve();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1500);

    expect(calls).toEqual(["A", "A→B"]);
    pending[1]?.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.getState().status).toBe("saved");
    expect(engine.isDirty()).toBe(false);
  });

  it("保存に失敗したら state が error になり、次の入力で再試行する", async () => {
    let shouldFail = true;
    const calls: string[] = [];
    const engine = createAutosaveEngine<string>({
      delayMs: 1500,
      now: () => FIXED_NOW,
      save: async (value) => {
        calls.push(value);
        if (shouldFail) throw new Error("保存に失敗しました");
      },
    });

    engine.change("失敗する値");
    await vi.advanceTimersByTimeAsync(1500);

    const failed = engine.getState();
    expect(failed.status).toBe("error");
    expect(failed.error).toBe("保存に失敗しました");
    expect(formatAutosaveLabel(failed)).toContain("自動保存に失敗しました");

    // 入力すれば再試行される(値は失われない)
    shouldFail = false;
    engine.change("失敗する値2");
    expect(engine.getState().status).toBe("idle");
    await vi.advanceTimersByTimeAsync(1500);

    expect(calls).toEqual(["失敗する値", "失敗する値2"]);
    expect(engine.getState().status).toBe("saved");
  });

  it("sync した値は保存しない", async () => {
    const recorder = createRecorder();
    const { engine, states } = setup(recorder);

    engine.sync("読み込み済み");
    engine.change("読み込み済み");
    await vi.advanceTimersByTimeAsync(5000);

    expect(recorder.calls).toHaveLength(0);
    expect(states).toHaveLength(0);
  });

  it("markSaved で「保存しました」になる", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.sync("手動保存前");
    engine.markSaved();

    const state = engine.getState();
    expect(state.status).toBe("saved");
    expect(formatAutosaveLabel(state)).toBe("保存しました 12:34");
  });

  it("自動保存の文言は「自動保存済み HH:MM」", async () => {
    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("文言");
    await vi.advanceTimersByTimeAsync(1500);

    expect(formatAutosaveLabel(engine.getState())).toBe("自動保存済み 12:34");
  });

  it("項目を切り替えたら古い保存結果で基準値が壊れない", async () => {
    const pending: ReturnType<typeof createDeferred>[] = [];
    const calls: string[] = [];
    const engine = createAutosaveEngine<string>({
      delayMs: 1500,
      save: (value) => {
        calls.push(value);
        const deferred = createDeferred();
        pending.push(deferred);
        return deferred.promise;
      },
    });

    engine.change("項目Aの変更");
    const flushing = engine.flush(); // A の保存が始まる
    await vi.advanceTimersByTimeAsync(0); // 保存関数が呼ばれるまで進める
    engine.sync("項目B"); // 保存中に別の項目へ切り替え
    pending[0]?.resolve();
    await flushing;

    expect(engine.isDirty()).toBe(false);
    expect(engine.getState().status).toBe("idle");

    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual(["項目Aの変更"]);
  });

  it("dispose 後はタイマーが動かない", async () => {    const recorder = createRecorder();
    const { engine } = setup(recorder);

    engine.change("破棄");
    engine.dispose();
    await vi.advanceTimersByTimeAsync(5000);

    expect(recorder.calls).toHaveLength(0);
  });
});
