import { z } from "zod";

export const rubyStyleSchema = z.enum(["kanji", "katakana", "latin", "all"]);
export const emphStyleSchema = z.enum(["dot", "circle", "open", "none"]);

export const rubyRuleEntrySchema = z.object({
  surface: z.string().min(1).max(100),
  ruby: z.string().min(1).max(200),
});

export const rubyRulesSchema = z.object({
  dictionary: z.array(rubyRuleEntrySchema).max(1000).optional(),
  emphWords: z.array(z.string().min(1).max(100)).max(300).optional(),
  maxRubyLength: z.number().int().min(1).max(200).optional(),
});

export const rubyPresetCreateSchema = z.object({
  name: z.string().min(1).max(100),
  /** null / 未指定なら全作品共通、値があれば作品専用 */
  workId: z.string().min(1).max(64).nullable().optional(),
  rubyStyle: rubyStyleSchema,
  emphStyle: emphStyleSchema,
  rules: rubyRulesSchema.optional(),
});

export const rubyPresetUpdateSchema = rubyPresetCreateSchema.partial();

/** エディタの選択範囲をセグメント化した入力（既存ルビ・圏点を保持したまま自動付与する） */
export const notationSegmentSchema = z.object({
  text: z.string().max(200_000),
  ruby: z.string().min(1).max(200).optional(),
  emph: z.boolean().optional(),
});

export const rubyPresetApplySchema = z
  .object({
    workId: z.string().min(1).max(64),
    presetId: z.string().min(1).max(64),
    /** 選択範囲のテキスト */
    text: z.string().min(1).max(200_000).optional(),
    /** 選択範囲をセグメント化したもの（text より優先） */
    segments: z.array(notationSegmentSchema).min(1).max(5_000).optional(),
    /** クライアント側で組み立てた追加辞書（英語→カタカナ読みなど） */
    extraTerms: z.array(rubyRuleEntrySchema).max(1_000).optional(),
  })
  .refine((value) => Boolean(value.text) || Boolean(value.segments?.length), {
    message: "適用するテキストがありません",
    path: ["text"],
  });

export type RubyPresetCreateInput = z.infer<typeof rubyPresetCreateSchema>;
export type RubyPresetUpdateInput = z.infer<typeof rubyPresetUpdateSchema>;
export type RubyPresetApplyInput = z.infer<typeof rubyPresetApplySchema>;
