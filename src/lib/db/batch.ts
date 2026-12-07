import { SQL } from "drizzle-orm";
import type { AppDb } from "@/lib/db";

type BatchCapable = { batch?: (queries: unknown[]) => Promise<unknown> };

/**
 * D1 の session.batch() は各アイテムの `_prepare()` を呼ぶため、drizzle の
 * クエリビルダ(insert/update/delete/select)しか載せられない。SQL オブジェクト
 * (sql`...` / sql.raw(...))や Promise が混ざると本番 D1 でだけ
 * "_prepare is not a function" で落ちる(ローカルは batch が無く逐次実行
 * されるため検出できない)。そのため batch に載せる前に仕分けする。
 */
function isBatchableQuery(item: unknown): boolean {
  return (
    typeof item === "object" &&
    item !== null &&
    typeof (item as { _prepare?: unknown })._prepare === "function"
  );
}

function isThenable(item: unknown): item is PromiseLike<unknown> {
  return (
    item !== null &&
    (typeof item === "object" || typeof item === "function") &&
    typeof (item as { then?: unknown }).then === "function"
  );
}

/** batch に載せられないアイテムを、そのアイテムの正しい方法で 1 件実行する */
async function runSequentialOne(db: AppDb, item: unknown): Promise<void> {
  if (item instanceof SQL) {
    await db.run(item);
    return;
  }
  if (isThenable(item)) {
    await item;
    return;
  }
  if (typeof item === "string") {
    await db.run(item as Parameters<AppDb["run"]>[0]);
    return;
  }
  // それ以外は「実行済みの結果オブジェクト」として扱い、何もしない。
  // クエリビルダは thenable なので、async 関数の戻り値として返す/await すると
  // Promise の同化でその場で実行され、結果オブジェクトに化ける
  // (例: works/store.ts の buildProvenanceUpsert 経由の provenanceQuery)。
  // 旧来の逐次実行では await されるだけの no-op で、正しく書き込まれていた。
  // 本番 D1 では結果オブジェクトが batch に混ざると "_prepare is not a function"
  // で落ちるため、ここで明示的に完了扱いにする。
}

/**
 * D1 は batch で複数クエリを 1 往復にまとめる。
 * ローカル(better-sqlite3)には batch がないので逐次実行する。
 *
 * 堅牢化(本番 D1 の "_prepare is not a function" 対策):
 * - `_prepare` を持つクエリビルダだけを batch に載せ、それ以外
 *   (SQL オブジェクト・Promise・実行済みの結果オブジェクト等)は
 *   元の並び順のまま逐次実行する。
 *   連続するビルダはまとめて batch するので、全体の実行順序は保たれる。
 * - db.batch 自体が例外を投げた場合も、そのグループを逐次実行に
 *   フォールバックして全体を成功させる(D1 の batch は失敗時に
 *   全文ロールバックされるため、再実行しても二重適用にはならない)。
 */
export async function runBatch(db: AppDb, queries: unknown[]): Promise<void> {
  const batch = (db as unknown as BatchCapable).batch;
  const batchFn = typeof batch === "function" ? batch : null;

  let pending: unknown[] = [];
  const flushBatch = async (): Promise<void> => {
    if (pending.length === 0) return;
    const items = pending;
    pending = [];
    if (!batchFn) {
      for (const item of items) await runSequentialOne(db, item);
      return;
    }
    try {
      await batchFn.call(db, items);
    } catch (error) {
      console.error(
        "[db] batch fallback: db.batch failed, running sequentially",
        error,
      );
      for (const item of items) await runSequentialOne(db, item);
    }
  };

  for (const query of queries) {
    if (batchFn && isBatchableQuery(query)) {
      pending.push(query);
    } else {
      await flushBatch();
      await runSequentialOne(db, query);
    }
  }
  await flushBatch();
}

/**
 * D1(Cloudflare)では 1 ステートメントのバインドパラメータが最大 100 個。
 * `inArray` に ID をまとめて渡すと超過するため、余裕を見て 90 件ずつに分割する。
 */
export const ID_CHUNK_SIZE = 90;

/** 1 回の `db.batch` に載せるステートメント数の上限 */
export const BATCH_STATEMENT_LIMIT = 100;

/** 配列を size 件ずつに分割する(空配列なら空配列を返す) */
export function chunkIds<T>(ids: readonly T[], size: number = ID_CHUNK_SIZE): T[][] {
  if (size <= 0) throw new Error("チャンクサイズは 1 以上で指定してください");
  const chunks: T[][] = [];
  for (let start = 0; start < ids.length; start += size) {
    chunks.push(ids.slice(start, start + size));
  }
  return chunks;
}

/**
 * `inArray` を使うクエリを ID チャンクごとに実行し、結果を 1 本の配列に結合する。
 * D1 のバインドパラメータ上限(100)を超えないようにするためのヘルパー。
 * 並び順は「チャンク順 → チャンク内の DB が返した順」になる。
 */
export async function selectInChunks<TRow>(
  ids: readonly string[],
  run: (chunk: string[]) => PromiseLike<TRow[]>,
  size: number = ID_CHUNK_SIZE,
): Promise<TRow[]> {
  const rows: TRow[] = [];
  for (const chunk of chunkIds(ids, size)) {
    rows.push(...(await run(chunk)));
  }
  return rows;
}

/**
 * ステートメントを分割して `runBatch` を複数回呼ぶ。大量の削除・挿入で
 * 1 回の batch が大きくなりすぎるのを防ぐ。
 *
 * 注意: batch を分割すると 1 回ごとにトランザクションが分かれるため、
 * 途中で失敗しても先行バッチの変更はロールバックされない(全体の原子性は下がる)。
 */
export async function runBatchChunked(
  db: AppDb,
  queries: unknown[],
  chunkSize: number = BATCH_STATEMENT_LIMIT,
): Promise<void> {
  for (const chunk of chunkIds(queries, chunkSize)) {
    await runBatch(db, chunk);
  }
}
