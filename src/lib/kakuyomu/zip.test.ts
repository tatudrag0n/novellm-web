import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { kakuyomuZipToSegments } from "./parse";
import { readZipEntries } from "./zip";

interface TestEntry {
  name: string;
  data: string | Uint8Array;
  /** true なら deflate(方式 8)で圧縮する */
  deflate?: boolean;
  /** 圧縮方式を明示的に上書きする(未対応方式のテスト用) */
  method?: number;
  /** 拡張フィールドのバイト数(実際の ZIP はこれを持つことが多い) */
  extraBytes?: number;
  /** 中央ディレクトリのコメント */
  comment?: string;
  /** true ならデータディスクリプタ方式(ローカルヘッダのサイズは 0)にする */
  dataDescriptor?: boolean;
  /** true なら暗号化フラグ(bit 0)を立てる */
  encrypted?: boolean;
}

function u16(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff];
}

function u32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

/**
 * テスト用の最小 ZIP を組み立てる(外部依存なし)。
 * CRC は 0 のままだが、リーダーは CRC を検証しないので問題ない。
 */
function buildZip(entries: TestEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: number[] = [];
  const centralParts: number[] = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const method = entry.method ?? (entry.deflate ? 8 : 0);
    const payload = method === 8 ? new Uint8Array(deflateRawSync(data)) : data;
    const localHeaderOffset = localParts.length;
    // 実際の ZIP は拡張フィールドを持つことが多いので、読み飛ばしも検証できるようにする
    const extraBytes = new Uint8Array(entry.extraBytes ?? 0);
    const commentBytes = encoder.encode(entry.comment ?? "");
    // bit 3(データディスクリプタ)が立つとローカルヘッダのサイズは 0 になる
    const flags = 0x0800 | (entry.dataDescriptor ? 0x0008 : 0) | (entry.encrypted ? 0x0001 : 0);
    const localPayloadSize = entry.dataDescriptor ? 0 : payload.length;
    const localDataSize = entry.dataDescriptor ? 0 : data.length;

    // ローカルヘッダ(30 バイト + ファイル名 + 拡張フィールド)
    localParts.push(
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(flags), // 一般フラグ bit 11 = UTF-8 名
      ...u16(method),
      ...u16(0),
      ...u16(0),
      ...u32(0), // crc32(未検証)
      ...u32(localPayloadSize),
      ...u32(localDataSize),
      ...u16(nameBytes.length),
      ...u16(extraBytes.length),
      ...nameBytes,
      ...extraBytes,
      ...payload,
    );

    // 中央ディレクトリエントリ(46 バイト + ファイル名 + 拡張フィールド + コメント)
    centralParts.push(
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(flags),
      ...u16(method),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(payload.length),
      ...u32(data.length),
      ...u16(nameBytes.length),
      ...u16(extraBytes.length),
      ...u16(commentBytes.length),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(localHeaderOffset),
      ...nameBytes,
      ...extraBytes,
      ...commentBytes,
    );
  }

  const centralDirectoryOffset = localParts.length;
  const bytes = new Uint8Array([
    ...localParts,
    ...centralParts,
    // End of Central Directory(22 バイト)
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralParts.length),
    ...u32(centralDirectoryOffset),
    ...u16(0),
  ]);
  return bytes;
}

describe("readZipEntries", () => {
  it("無圧縮(方式 0)のエントリを読む", async () => {
    const entries = await readZipEntries(buildZip([{ name: "about.txt", data: "タイトル 作品名" }]));
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe("about.txt");
    expect(entries[0].text).toBe("タイトル 作品名");
  });

  it("deflate(方式 8)のエントリを読む", async () => {
    const body = "【本文（1行）】\n　本文です。\n".repeat(20);
    const entries = await readZipEntries(
      buildZip([
        { name: "about.txt", data: "タイトル 作品名", deflate: true },
        { name: "episode_0001.txt", data: body, deflate: true },
      ]),
    );
    expect(entries.map((entry) => entry.name)).toEqual(["about.txt", "episode_0001.txt"]);
    expect(entries[1].text).toBe(body);
  });

  it("BOM を除去し、ディレクトリエントリは無視する", async () => {
    const entries = await readZipEntries(
      buildZip([
        { name: "backup/", data: "" },
        { name: "backup/about.txt", data: "\uFEFFタイトル 作品名" },
      ]),
    );
    expect(entries.map((entry) => entry.name)).toEqual(["backup/about.txt"]);
    expect(entries[0].text).toBe("タイトル 作品名");
  });

  it("ArrayBuffer でも Uint8Array でも読める", async () => {
    const zip = buildZip([{ name: "about.txt", data: "タイトル 作品名" }]);
    const fromArrayBuffer = await readZipEntries(
      zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer,
    );
    const fromUint8Array = await readZipEntries(zip);
    expect(fromArrayBuffer).toEqual(fromUint8Array);
  });

  it("ZIP でないデータは日本語エラーになる", async () => {
    await expect(readZipEntries(new Uint8Array([1, 2, 3]))).rejects.toThrow(
      /ZIPの読み込みに失敗しました/,
    );
    await expect(readZipEntries(new TextEncoder().encode("これはZIPではありません"))).rejects.toThrow(
      /ZIPの読み込みに失敗しました/,
    );
  });

  it("中央ディレクトリが壊れていてもエラーになる", async () => {
    const zip = buildZip([{ name: "about.txt", data: "タイトル" }]);
    const broken = zip.slice();
    const eocdOffset = broken.length - 22;
    // EOCD の中央ディレクトリオフセット(リトルエンディアン)を読み、その先頭シグネチャを壊す
    const centralOffset =
      broken[eocdOffset + 16] |
      (broken[eocdOffset + 17] << 8) |
      (broken[eocdOffset + 18] << 16) |
      (broken[eocdOffset + 19] << 24);
    broken[centralOffset] = 0x00;
    await expect(readZipEntries(broken)).rejects.toThrow(/ZIPの読み込みに失敗しました/);
  });

  it("ZIP64 は明示的にエラーにする", async () => {
    const zip = buildZip([{ name: "about.txt", data: "タイトル" }]);
    const eocdOffset = zip.length - 22;
    // 中央ディレクトリのオフセットを ZIP64 マーカー(0xFFFFFFFF)にする
    zip[eocdOffset + 16] = 0xff;
    zip[eocdOffset + 17] = 0xff;
    zip[eocdOffset + 18] = 0xff;
    zip[eocdOffset + 19] = 0xff;
    await expect(readZipEntries(zip)).rejects.toThrow(/ZIP64/);
  });

  it("未対応の圧縮方式はエラーになる", async () => {
    await expect(
      readZipEntries(buildZip([{ name: "about.txt", data: "タイトル", method: 12 }])),
    ).rejects.toThrow(/未対応の圧縮方式/);
  });

  it("拡張フィールド・コメント・データディスクリプタがあっても読める", async () => {
    const entries = await readZipEntries(
      buildZip([
        { name: "about.txt", data: "タイトル 作品名", extraBytes: 12, dataDescriptor: true },
        { name: "episode_0001.txt", data: "本文です", deflate: true, extraBytes: 4, comment: "note" },
      ]),
    );
    expect(entries.map((entry) => entry.name)).toEqual(["about.txt", "episode_0001.txt"]);
    expect(entries.map((entry) => entry.text)).toEqual(["タイトル 作品名", "本文です"]);
  });

  it("パスワード付き(暗号化)ZIP は明示的にエラーにする", async () => {
    await expect(
      readZipEntries(buildZip([{ name: "about.txt", data: "タイトル", encrypted: true }])),
    ).rejects.toThrow(/パスワード付き/);
  });

  it("エントリが 0 件でも空配列を返す", async () => {
    await expect(readZipEntries(buildZip([]))).resolves.toEqual([]);
  });
});

describe("ZIP → segments の通し確認", () => {
  it("実際のバックアップ形式(ZIP)から作品情報と各話を取り出せる", async () => {
    const about = [
      "タイトル 転生した令嬢は最強です",
      "作者名 山田太郎",
      "連載状態 連載中",
      "ジャンル 異世界ファンタジー",
      "キャッチコピー 最強令嬢の無双録",
      "紹介文の行数 2",
      "紹介文",
      "1行目の紹介文",
      "2行目の紹介文",
      "タグ",
      "- 異世界ファンタジー",
      "- 恋愛",
      "作成日時 2026-04-23 20:33:05（+09:00）",
      "目次",
      "第1話 出会い",
      "第2話 再会",
    ].join("\n");
    const episode1 = [
      "【タイトル】",
      "第1話 出会い",
      "",
      "【公開状態】",
      "公開",
      "",
      "【文字数】",
      "1,234文字",
      "",
      "【本文（3行）】",
      "　朝の駅で二人は出会った。",
      "「はじめまして」",
      "【了】",
      "",
    ].join("\n");
    const episode2 = [
      "【タイトル】",
      "第2話 再会",
      "",
      "【公開状態】",
      "下書き",
      "",
      "【本文（1行）】",
      "三日後、同じ場所で再会した。",
      "",
    ].join("\n");

    const entries = await readZipEntries(
      buildZip([
        { name: "episode_0002.txt", data: episode2, deflate: true },
        { name: "about.txt", data: about, deflate: true },
        { name: "episode_0001.txt", data: episode1, deflate: true },
      ]),
    );
    const result = kakuyomuZipToSegments(entries);

    expect(result.about.title).toBe("転生した令嬢は最強です");
    expect(result.about.authorName).toBe("山田太郎");
    expect(result.about.description).toBe("1行目の紹介文\n2行目の紹介文");
    expect(result.about.tags).toEqual(["異世界ファンタジー", "恋愛"]);
    expect(result.about.toc).toEqual(["第1話 出会い", "第2話 再会"]);
    expect(result.segments).toEqual([
      {
        title: "第1話 出会い",
        body: "　朝の駅で二人は出会った。\n「はじめまして」\n【了】",
        visibility: "public",
        publishAt: null,
        sourceStatus: "公開",
      },
      {
        title: "第2話 再会",
        body: "三日後、同じ場所で再会した。",
        visibility: "private",
        publishAt: null,
        sourceStatus: "下書き",
      },
    ]);
  });
});
