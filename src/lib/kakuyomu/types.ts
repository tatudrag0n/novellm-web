/**
 * カクヨム(kakuyomu.jp)の公式バックアップ ZIP を扱うための型。
 *
 * ZIP 直下の about.txt / episode_0001.txt … を読み取り、
 * 作品情報と「各話の題名 + 本文」を取り出す。
 */

/** about.txt から読み取った作品情報。値が無い項目は空文字・空配列。 */
export interface KakuyomuAbout {
  /** タイトル */
  title: string;
  /** 作者名 */
  authorName: string;
  /** ジャンル */
  genre: string;
  /** 連載状態（連載中 / 完結済など）。無ければ空文字 */
  serialStatus: string;
  /** 長編/短編の明示があれば。無ければ null（推定しない） */
  lengthType: "long" | "short" | null;
  /** キャッチコピー */
  catchphrase: string;
  /** 紹介文(複数行のときは改行を保ったまま) */
  description: string;
  /** タグ(先頭の「- 」などの記号は除去済み) */
  tags: string[];
  /** 目次(各話の題名。話番号順) */
  toc: string[];
}

/** episode_0001.txt から読み取った 1 話分。 */
export interface KakuyomuEpisode {
  /** 【タイトル】の値。見出しが無い/空なら空文字 */
  title: string;
  /** 【本文（N行）】以降の本文(先頭の字下げ・空行を保持) */
  body: string;
  /** 【公開状態】の値(公開済/予約公開/下書きなど)。見出しが無ければ null */
  published: string | null;
  /** 【公開日時】の値(ISO文字列)。見出しが無い/解釈できなければ null */
  publishedAt: string | null;
}

/** 振り分けプレビューに渡す 1 話分。SplitSegment と構造的に互換。 */
export interface KakuyomuSegment {
  title: string;
  body: string;
  /**
   * カクヨム側の公開状態から決めた取り込み後の公開状態。
   * 公開済=public、下書き/不明=private、予約公開=public＋publishAt(未来)で時刻まで出ない。
   */
  visibility: "public" | "private";
  /** 予約公開の公開時刻(ISO文字列)。それ以外は null */
  publishAt: string | null;
  /** 元の【公開状態】の表記(プレビュー表示用)。無ければ null */
  sourceStatus: string | null;
}

/** ZIP 全体の解析結果。 */
export interface KakuyomuZipResult {
  about: KakuyomuAbout;
  segments: KakuyomuSegment[];
}

/** readZipEntries が返す 1 エントリ。 */
export interface ZipEntry {
  /** ZIP 内のパス(ディレクトリ区切りは「/」) */
  name: string;
  /** UTF-8 でデコードした内容(BOM は除去済み) */
  text: string;
}
