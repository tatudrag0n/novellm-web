import { z } from "zod";

export const characterInputSchema = z.object({
  name: z.string().min(1).max(100),
  kana: z.string().max(100).optional(),
  aliases: z.array(z.string().max(100)).max(20).optional(),
  color: z.string().max(20).nullable().optional(),
  role: z.string().max(100).optional(),
  age: z.string().max(100).optional(),
  appearance: z.string().max(5000).optional(),
  personality: z.string().max(5000).optional(),
  background: z.string().max(5000).optional(),
  notes: z.string().max(5000).optional(),
});

export type CharacterInput = z.infer<typeof characterInputSchema>;
