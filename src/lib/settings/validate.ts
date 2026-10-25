import { z } from "zod";

export const settingDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(200_000),
  sourceName: z.string().max(255).optional(),
});
