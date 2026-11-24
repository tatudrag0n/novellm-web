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
