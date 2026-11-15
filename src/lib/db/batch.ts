import type { AppDb } from "@/lib/db";

type BatchCapable = { batch?: (queries: unknown[]) => Promise<unknown> };

/**
 * D1 は batch で複数クエリを 1 往復にまとめる。
 * ローカル(better-sqlite3)には batch がないので逐次実行する。
 */
export async function runBatch(db: AppDb, queries: unknown[]): Promise<void> {
  const batch = (db as unknown as BatchCapable).batch;
  if (typeof batch === "function") {
    await batch.call(db, queries);
    return;
  }
  for (const query of queries) {
    await (query as Promise<unknown>);
  }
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
