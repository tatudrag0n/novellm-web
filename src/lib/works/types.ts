export type UnitKind = "volume" | "chapter" | "episode" | "scene";
export type RevisionReason = "auto" | "manual" | "restore" | "ai_adopt";

export interface WorkRow {
  id: string;
  title: string;
  author: string;
  description: string;
  visibility: "private" | "public";
  publicSlug: string | null;
  publishedAt: string | null;
  showProvenance: boolean;
  genre: string;
  /** 形式（長編 / 短編） */
  lengthType: "long" | "short";
  tags: string[];
  status: "serializing" | "completed";
  createdAt: string;
  updatedAt: string;
}

export interface UnitRow {
  id: string;
  parentId: string | null;
  kind: UnitKind;
  title: string;
  sortKey: string;
  charCount: number;
  docExists: boolean;
  /** 話ごとの公開状態。作品が公開中でも private の話は公開側に出ない */
  visibility: "private" | "public";
  /** この話を最初に公開した時刻（ISO文字列）。未公開は null */
  publishedAt: string | null;
  /** 予約投稿の公開時刻（ISO文字列）。null は即時公開 */
  publishAt: string | null;
  updatedAt: string;
}

export interface DocState {
  docJson: string;
  plainText: string;
  charCount: number;
  updatedAt: string;
}

export interface RevisionRow {
  id: string;
  reason: RevisionReason;
  charCount: number;
  createdAt: string;
}
