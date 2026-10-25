export interface WorldTermRow {
  id: string;
  workId: string;
  term: string;
  reading: string;
  category: string;
  description: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorldTermInput {
  term: string;
  reading?: string;
  category?: string;
  description?: string;
  notes?: string;
}

export interface TimelinePointRow {
  id: string;
  workId: string;
  title: string;
  dateLabel: string;
  description: string;
  sortKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimelinePointInput {
  title: string;
  dateLabel?: string;
  description?: string;
}
