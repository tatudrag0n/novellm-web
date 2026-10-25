import { z } from "zod";

export const worldTermInputSchema = z.object({
  term: z.string().min(1).max(200),
  reading: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
  description: z.string().max(10_000).optional(),
  notes: z.string().max(5_000).optional(),
});

export const timelinePointInputSchema = z.object({
  title: z.string().min(1).max(200),
  dateLabel: z.string().max(100).optional(),
  description: z.string().max(10_000).optional(),
});

export type WorldTermInput = z.infer<typeof worldTermInputSchema>;
export type TimelinePointInput = z.infer<typeof timelinePointInputSchema>;
