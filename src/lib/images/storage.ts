/**
 * 生成画像の保存先。
 * 本番は Cloudflare KV バインディング `IMAGES`、ローカル開発は `.data/images/` を使う。
 *
 * KV は書き込み直後の読み取りが最大 60 秒ほど古い場合があるため、
 * 生成直後のレスポンスにはデータ URL を含めて画面に即時表示する。
 */

interface KVLike {
  put(
    key: string,
    value: ArrayBuffer,
    options?: { metadata?: Record<string, unknown> },
  ): Promise<void>;
  get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>;
  delete(key: string): Promise<void>;
}

async function kv(): Promise<KVLike> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const ctx = await getCloudflareContext({ async: true });
  const bucket = (ctx.env as Record<string, unknown>).IMAGES as KVLike | undefined;
  if (!bucket) throw new Error("画像ストレージ(KV: IMAGES)が設定されていません");
  return bucket;
}

async function localFile(key: string): Promise<string> {
  const { join } = await import("node:path");
  return join(process.cwd(), ".data", "images", key);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function putImage(
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    const bucket = await kv();
    await bucket.put(key, toArrayBuffer(bytes), { metadata: { contentType } });
    return;
  }
  const [{ mkdir, writeFile }, { dirname }] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const file = await localFile(key);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

export async function readImage(key: string): Promise<Uint8Array | null> {
  if (process.env.NODE_ENV === "production") {
    const bucket = await kv();
    const buffer = await bucket.get(key, "arrayBuffer");
    return buffer ? new Uint8Array(buffer) : null;
  }
  const [{ readFile }, { join }] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  try {
    const file = join(process.cwd(), ".data", "images", key);
    const buffer = await readFile(file);
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function deleteImage(key: string): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    const bucket = await kv();
    await bucket.delete(key);
    return;
  }
  const { rm } = await import("node:fs/promises");
  try {
    await rm(await localFile(key), { force: true });
  } catch {
    // すでに無い場合は無視
  }
}
