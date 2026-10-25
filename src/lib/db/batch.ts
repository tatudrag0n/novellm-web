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
