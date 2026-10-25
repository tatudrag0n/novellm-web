export const EXPR_TYPES = ["metaphor", "emotion", "scene", "action", "other"] as const;
export type ExpressionType = (typeof EXPR_TYPES)[number];

export const EXPR_TYPE_LABEL: Record<ExpressionType, string> = {
  metaphor: "比喩",
  emotion: "感情",
  scene: "情景",
  action: "動作",
  other: "その他",
};

export interface ExpressionRow {
  id: string;
  workId: string;
  text: string;
  type: ExpressionType;
  intensity: number;
  emotionTags: string[];
  sceneTags: string[];
  usageConditions: string;
  avoidConditions: string;
  targetCharIds: string[];
  sourceMemo: string;
  isFixed: boolean;
  createdAt: string;
  updatedAt: string;
  usageCount: number;
}

export interface ExpressionInput {
  text: string;
  type: ExpressionType;
  intensity?: number;
  emotionTags?: string[];
  sceneTags?: string[];
  usageConditions?: string;
  avoidConditions?: string;
  sourceMemo?: string;
  isFixed?: boolean;
}

export interface ExpressionUsageRow {
  id: string;
  unitId: string;
  unitTitle: string;
  occurredAt: string;
  note: string;
}

export interface ExpressionDetail {
  expression: ExpressionRow;
  usage: ExpressionUsageRow[];
}
