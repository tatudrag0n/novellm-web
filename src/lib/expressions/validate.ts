import { z } from "zod";
import { EXPR_TYPES } from "./types";

export const expressionInputSchema = z.object({
  text: z.string().min(1).max(500),
  type: z.enum(EXPR_TYPES),
  intensity: z.number().int().min(1).max(5).optional(),
  emotionTags: z.array(z.string().max(50)).max(20).optional(),
  sceneTags: z.array(z.string().max(50)).max(20).optional(),
  usageConditions: z.string().max(2000).optional(),
  avoidConditions: z.string().max(2000).optional(),
  sourceMemo: z.string().max(2000).optional(),
  isFixed: z.boolean().optional(),
});

export const expressionUsageSchema = z.object({
  unitId: z.uuid(),
  note: z.string().max(500).optional(),
});

export const expressionListQuerySchema = z.object({
  q: z.string().max(200).optional(),
  type: z.enum(EXPR_TYPES).optional(),
  intensityMin: z.coerce.number().int().min(1).max(5).optional(),
});
