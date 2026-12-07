import { SQL, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { runBatch } from "./batch";
import type { AppDb } from "@/lib/db";

/**
 * drizzle のクエリビルダ相当のフェイク。
 * `_prepare()` を持ち、await(then)でも実行できる。実行されると名前を記録する。
 */
class FakeBuilder implements PromiseLike<null> {
  constructor(
    private readonly name: string,
    private readonly executed: string[],
  ) {}

  _prepare(): { name: string } {
    return { name: this.name };
  }

  then<TResult1 = null, TResult2 = never>(
    onfulfilled?: ((value: null) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    this.executed.push(this.name);
    return Promise.resolve(null).then(onfulfilled, onrejected);
  }
}

/**
 * 本番 D1 の db 相当のフェイク。batch は drizzle の D1 セッションと同様に
 * 各アイテムの `_prepare()` を呼ぶ(`_prepare` が無いアイテムが混ざると
 * TypeError で落ちる、本番で起きた障害の再現)。
 */
function makeD1Db(executed: string[], options?: { batchError?: Error }) {
  return {
    batch: vi.fn(async (queries: unknown[]) => {
      if (options?.batchError) throw options.batchError;
      for (const query of queries) {
        const prepared = (
          query as { _prepare: () => { name: string } }
        )._prepare();
        executed.push(`batch:${prepared.name}`);
      }
    }),
    run: vi.fn(async (item: unknown) => {
      const text = item instanceof SQL ? "sql-object" : String(item);
      executed.push(`run:${text}`);
    }),
  };
}

describe("runBatch", () => {
  it("ビルダだけの配列は batch でまとめて実行される", async () => {
    const executed: string[] = [];
    const db = makeD1Db(executed);
    const queries = [
      new FakeBuilder("insert-a", executed),
      new FakeBuilder("update-b", executed),
      new FakeBuilder("delete-c", executed),
    ];

    await runBatch(db as unknown as AppDb, queries);

    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(db.batch).toHaveBeenCalledWith(queries);
    expect(db.run).not.toHaveBeenCalled();
    expect(executed).toEqual(["batch:insert-a", "batch:update-b", "batch:delete-c"]);
  });

  it("SQL オブジェクトや Promise が混ざっても例外にならず、元の順序で全件実行される", async () => {
    const executed: string[] = [];
    const db = makeD1Db(executed);
    // _prepare を持たない thenable(await された時点で実行を記録する)
    const thenableItem: PromiseLike<null> = {
      then(onfulfilled) {
        executed.push("thenable");
        return Promise.resolve(null).then(onfulfilled);
      },
    };
    // 素の Promise は生成時点から実行が進むため、順序ではなく実行有無だけを見る
    let promiseRan = false;
    const promiseItem = Promise.resolve().then(() => {
      promiseRan = true;
    });
    const queries: unknown[] = [
      new FakeBuilder("insert-a", executed),
      sql.raw("CREATE TABLE t (id text)"),
      thenableItem,
      promiseItem,
      new FakeBuilder("insert-b", executed),
    ];

    await expect(
      runBatch(db as unknown as AppDb, queries),
    ).resolves.toBeUndefined();

    expect(promiseRan).toBe(true);
    expect(executed).toEqual([
      "batch:insert-a",
      "run:sql-object",
      "thenable",
      "batch:insert-b",
    ]);
  });

  it("実行済みの結果オブジェクトが混ざっても例外にならず、他のアイテムが実行される", async () => {
    const executed: string[] = [];
    const db = makeD1Db(executed);
    // async 関数の戻り値として await されたクエリビルダは Promise の同化で
    // 実行され、結果オブジェクトに化けて配列へ混ざる(本番障害の実物)
    const executedResult = { changes: 1, lastInsertRowid: 1 };
    const queries: unknown[] = [
      new FakeBuilder("insert-a", executed),
      executedResult,
      new FakeBuilder("insert-b", executed),
    ];

    await expect(
      runBatch(db as unknown as AppDb, queries),
    ).resolves.toBeUndefined();

    expect(executed).toEqual(["batch:insert-a", "batch:insert-b"]);
    expect(db.run).not.toHaveBeenCalled();
  });

  it("db.batch が例外を投げても逐次実行にフォールバックして全件実行される", async () => {
    const executed: string[] = [];
    const failure = new Error("s2._prepare is not a function");
    const db = makeD1Db(executed, { batchError: failure });
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const queries = [
        new FakeBuilder("insert-a", executed),
        new FakeBuilder("insert-b", executed),
      ];

      await expect(
        runBatch(db as unknown as AppDb, queries),
      ).resolves.toBeUndefined();

      // batch は失敗したが、await による逐次実行で両方とも実行された
      expect(executed).toEqual(["insert-a", "insert-b"]);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("batch fallback"),
        failure,
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("batch を持たない db(ローカル)では従来通り逐次実行される", async () => {
    const executed: string[] = [];
    const db = {
      run: vi.fn(async (item: unknown) => {
        const text = item instanceof SQL ? "sql-object" : String(item);
        executed.push(`run:${text}`);
      }),
    };
    const queries: unknown[] = [
      new FakeBuilder("insert-a", executed),
      sql.raw("CREATE TABLE t (id text)"),
    ];

    await runBatch(db as unknown as AppDb, queries);

    expect(executed).toEqual(["insert-a", "run:sql-object"]);
  });
});
