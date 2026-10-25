export interface SettingDocumentRow {
  id: string;
  workId: string;
  title: string;
  body: string;
  sourceName: string;
  distributedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SettingDocumentInput {
  title: string;
  body: string;
  sourceName?: string;
}
