/**
 * 依存パッケージを追加せずに ZIP を読む最小実装。
 *
 * 読む順序: End of Central Directory(EOCD) → Central Directory → 各エントリのローカルヘッダ。
 * - 圧縮方式 0(無圧縮) と 8(deflate) に対応。deflate は DecompressionStream("deflate-raw") で展開する
 *   (ブラウザ / Node 18+ / Cloudflare Workers で利用可)。
 * - ZIP64 は非対応(必要になったら明示的にエラーにする)。
 * - ファイル名は一般フラグ bit 11(UTF-8 フラグ)が立っていれば UTF-8、無ければ ASCII として扱う。
 * - 内容は UTF-8 でデコードし、BOM は除去する。ディレクトリエントリは無視する。
 * - 壊れている場合は日本語の Error を投げる。
 */

import type { ZipEntry } from "./types";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/** EOCD は 22 バイト固定部 + 最大 65535 バイトのコメント */
const EOCD_MIN_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;

const ZIP64_MARKER_16 = 0xffff;
const ZIP64_MARKER_32 = 0xffffffff;

const COMPRESSION_STORED = 0;
const COMPRESSION_DEFLATE = 8;

/** UTF-8 フラグ(一般フラグ bit 11) */
const FLAG_UTF8_NAME = 0x0800;

/** 暗号化フラグ(一般フラグ bit 0)。パスワード付き ZIP は非対応 */
const FLAG_ENCRYPTED = 0x0001;

const UTF8_BOM = 0xfeff;

function fail(reason: string): never {
  throw new Error(`ZIPの読み込みに失敗しました(${reason})`);
}

/** DecompressionStream の型を lib.dom のバージョンに依存せずに扱う */
interface MinimalDecompressionStreamConstructor {
  new (format: string): {
    readable: ReadableStream<Uint8Array>;
    writable: WritableStream<Uint8Array>;
  };
}

function getDecompressionStreamConstructor(): MinimalDecompressionStreamConstructor | null {
  const candidate = (globalThis as { DecompressionStream?: unknown }).DecompressionStream;
  return typeof candidate === "function"
    ? (candidate as unknown as MinimalDecompressionStreamConstructor)
    : null;
}

/** deflate の生ストリーム(raw deflate)を展開する */
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const Constructor = getDecompressionStreamConstructor();
  if (Constructor === null) {
    throw new Error(
      "ZIPの読み込みに失敗しました(この環境では deflate を展開できません。DecompressionStream に対応したブラウザでお試しください)",
    );
  }

  let stream: {
    readable: ReadableStream<Uint8Array>;
    writable: WritableStream<Uint8Array>;
  };
  try {
    stream = new Constructor("deflate-raw");
  } catch {
    throw new Error("ZIPの読み込みに失敗しました(deflate 形式の展開に対応していません)");
  }

  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  const chunks: Uint8Array[] = [];
  let total = 0;

  // 書き込みと読み出しを並行して進める(片方だけ await するとバックプレッシャーで止まる)
  const readAll = (async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (!value) continue;
      chunks.push(value);
      total += value.length;
    }
  })();

  try {
    await writer.write(data);
    await writer.close();
    await readAll;
  } catch {
    void reader.cancel().catch(() => undefined);
    void writer.abort().catch(() => undefined);
    throw new Error("ZIPの読み込みに失敗しました(deflate の展開に失敗しました)");
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  return text.charCodeAt(0) === UTF8_BOM ? text.slice(1) : text;
}

/**
 * エントリ名をデコードする。
 * 一般フラグ bit 11(UTF-8 フラグ)が立っていれば UTF-8、無ければ ASCII として扱う。
 * ASCII は UTF-8 の部分集合なので UTF-8 デコーダでそのまま読めるが、
 * フラグが無いのに UTF-8 として解釈できないバイト列(旧 ZIP の CP932 名など)は捨てる。
 */
function decodeEntryName(bytes: Uint8Array, isUtf8Name: boolean): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  return isUtf8Name ? text : text.replace(/\uFFFD/g, "");
}

/** EOCD の位置を末尾から探す */
function findEocdOffset(view: DataView, length: number): number {
  const lowerBound = Math.max(0, length - EOCD_MIN_SIZE - MAX_COMMENT_SIZE);
  for (let offset = length - EOCD_MIN_SIZE; offset >= lowerBound; offset--) {
    if (view.getUint32(offset, true) !== EOCD_SIGNATURE) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + EOCD_MIN_SIZE + commentLength <= length) return offset;
  }
  return fail("End of Central Directory が見つかりません。ZIP ファイルかご確認ください");
}

interface CentralEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

export async function readZipEntries(input: ArrayBuffer | Uint8Array): Promise<ZipEntry[]> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const length = bytes.byteLength;
  if (length < EOCD_MIN_SIZE) {
    fail("ファイルが短すぎます。ZIP ファイルかご確認ください");
  }

  const view = new DataView(bytes.buffer as ArrayBuffer, bytes.byteOffset, length);
  const eocdOffset = findEocdOffset(view, length);

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralDirectorySize = view.getUint32(eocdOffset + 12, true);
  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);

  if (
    entryCount === ZIP64_MARKER_16 ||
    centralDirectorySize === ZIP64_MARKER_32 ||
    centralDirectoryOffset === ZIP64_MARKER_32
  ) {
    fail("ZIP64 形式には対応していません");
  }
  if (centralDirectoryOffset + centralDirectorySize > length) {
    fail("中央ディレクトリが壊れています");
  }

  // 1) 中央ディレクトリを読み、エントリの一覧を作る
  const centralEntries: CentralEntry[] = [];
  let cursor = centralDirectoryOffset;
  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > length) fail("中央ディレクトリが途中で切れています");
    if (view.getUint32(cursor, true) !== CENTRAL_SIGNATURE) {
      fail("中央ディレクトリが壊れています");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    if (
      compressedSize === ZIP64_MARKER_32 ||
      uncompressedSize === ZIP64_MARKER_32 ||
      localHeaderOffset === ZIP64_MARKER_32
    ) {
      fail("ZIP64 形式には対応していません");
    }
    const nextCursor = cursor + 46 + nameLength + extraLength + commentLength;
    if (nextCursor > length) fail("中央ディレクトリが途中で切れています");

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = decodeEntryName(nameBytes, (flags & FLAG_UTF8_NAME) !== 0);
    if ((flags & FLAG_ENCRYPTED) !== 0) {
      fail(`${name} はパスワード付きの ZIP のため読み込めません`);
    }

    centralEntries.push({ name, method, compressedSize, localHeaderOffset });
    cursor = nextCursor;
  }

  // 2) 各エントリのローカルヘッダから実データを取り出す
  const entries: ZipEntry[] = [];
  for (const central of centralEntries) {
    // ディレクトリエントリは無視する
    if (central.name === "" || central.name.endsWith("/") || central.name.endsWith("\\")) continue;

    const localOffset = central.localHeaderOffset;
    if (localOffset + 30 > length) fail(`${central.name} のローカルヘッダが壊れています`);
    if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
      fail(`${central.name} のローカルヘッダが壊れています`);
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataOffset + central.compressedSize;
    if (dataEnd > length) fail(`${central.name} のデータが途中で切れています`);

    const raw = bytes.subarray(dataOffset, dataEnd);
    let content: Uint8Array;
    if (central.method === COMPRESSION_STORED) {
      content = raw;
    } else if (central.method === COMPRESSION_DEFLATE) {
      content = await inflateRaw(raw);
    } else {
      fail(`${central.name} は未対応の圧縮方式です(方式 ${central.method})`);
    }

    entries.push({ name: central.name, text: decodeUtf8(content) });
  }

  return entries;
}
