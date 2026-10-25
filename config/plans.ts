/**
 * Novellm のプラン定義(実装用の単一の真実の源)。
 * 金額は税込・JPY。AI クレジットは「AI 原価 ¥0.0002 = 1 クレジット」を基準とする。
 *
 * 注意: 有料版は商用利用可能な AI プロバイダーを利用する前提。
 * 単価は config/ai-pricing.ts に集約し、ベンダー変更・値下げ時に反映する。
 */

export type PlanId = 'free' | 'light' | 'medium' | 'heavy' | 'nova'

export interface PlanConfig {
  id: PlanId
  name: string
  /** 月額(税込・円)。0 は無料 */
  monthlyJpy: number
  /** 年額(税込・円)。2 か月分無料 */
  annualJpy: number
  /** 作品数の上限。null は無制限 */
  maxWorks: number | null
  /** 月間 AI クレジット(1 クレジット = AI 原価 ¥0.0002) */
  monthlyCredits: number
  /** クラウド保存容量(MB)。0 はローカルのみ */
  storageMb: number
  /** 利用可能な機能フラグ */
  features: string[]
  /** 標準テキストモデル */
  textModel: string | null
  /** 高品質モードのテキストモデル */
  premiumTextModel: string | null
  /** Stripe Price ID(環境変数名) */
  stripePriceEnv: string | null
  /** Stripe 年額 Price ID(環境変数名) */
  stripeAnnualPriceEnv: string | null
}

export const PLAN_ORDER: PlanId[] = ['free', 'light', 'medium', 'heavy', 'nova']

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    monthlyJpy: 0,
    annualJpy: 0,
    maxWorks: 2,
    monthlyCredits: 0,
    storageMb: 0,
    features: ['editor', 'local_save', 'file_save', 'markdown_export', 'revisions_10'],
    textModel: null,
    premiumTextModel: null,
    stripePriceEnv: null,
    stripeAnnualPriceEnv: null
  },
  light: {
    id: 'light',
    name: 'Light',
    monthlyJpy: 500,
    annualJpy: 5_000,
    maxWorks: null,
    monthlyCredits: 500_000,
    storageMb: 100,
    features: [
      'editor',
      'local_save',
      'file_save',
      'markdown_export',
      'revisions_unlimited',
      'cloud_save',
      'setting_check',
      'proofread',
      'auto_import'
    ],
    textModel: 'claude-haiku-5.5',
    premiumTextModel: null,
    stripePriceEnv: 'STRIPE_PRICE_LIGHT',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_LIGHT_ANNUAL'
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    monthlyJpy: 1_980,
    annualJpy: 19_800,
    maxWorks: null,
    monthlyCredits: 3_500_000,
    storageMb: 500,
    features: [
      'editor',
      'local_save',
      'file_save',
      'markdown_export',
      'revisions_unlimited',
      'cloud_save',
      'setting_check',
      'proofread',
      'auto_import',
      'generate_text',
      'character_simulation',
      'relationship_organize'
    ],
    textModel: 'claude-haiku-5.5',
    premiumTextModel: 'claude-sonnet-5.5',
    stripePriceEnv: 'STRIPE_PRICE_MEDIUM',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_MEDIUM_ANNUAL'
  },
  heavy: {
    id: 'heavy',
    name: 'Heavy',
    monthlyJpy: 10_000,
    annualJpy: 100_000,
    maxWorks: null,
    monthlyCredits: 12_500_000,
    storageMb: 2_048,
    features: [
      'editor',
      'local_save',
      'file_save',
      'markdown_export',
      'revisions_unlimited',
      'cloud_save',
      'setting_check',
      'proofread',
      'auto_import',
      'generate_text',
      'character_simulation',
      'relationship_organize',
      'image_generation',
      'cover_art',
      'manga_output',
      'image_song',
      'auto_post'
    ],
    textModel: 'claude-sonnet-5.5',
    premiumTextModel: null,
    stripePriceEnv: 'STRIPE_PRICE_HEAVY',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_HEAVY_ANNUAL'
  },
  nova: {
    id: 'nova',
    name: 'Nova',
    monthlyJpy: 30_000,
    annualJpy: 300_000,
    maxWorks: null,
    monthlyCredits: 50_000_000,
    storageMb: 10_240,
    features: [
      'editor',
      'local_save',
      'file_save',
      'markdown_export',
      'revisions_unlimited',
      'cloud_save',
      'setting_check',
      'proofread',
      'auto_import',
      'generate_text',
      'character_simulation',
      'relationship_organize',
      'image_generation',
      'cover_art',
      'manga_output',
      'image_song',
      'auto_post',
      'bulk_usage',
      'priority_support'
    ],
    textModel: 'claude-sonnet-5.5',
    premiumTextModel: null,
    stripePriceEnv: 'STRIPE_PRICE_NOVA',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_NOVA_ANNUAL'
  }
}

/**
 * クレジット換算の基準額(円)。
 * 1 クレジット = この金額分の AI 原価。機能・モデルが変わっても残量の意味が変わらない。
 * テキストのクレジットは config/ai-pricing.ts の単価から逆算する。
 */
export const CREDIT_JPY = 0.0002

/** AI 操作ごとのクレジット消費量(テキストは単価から逆算するため対象外) */
export const CREDIT_COSTS = {
  image: 20_000,
  mangaPage: 80_000,
  imageSong: 50_000,
  autoPost: 500
} as const

/** 1 か月に使える機能別の上限(原価の集中を防ぐ) */
export const FEATURE_CAPS: Partial<
  Record<Exclude<PlanId, 'free'>, Record<string, number>>
> = {
  heavy: {
    image_generation: 100,
    manga_output: 30,
    image_song: 20,
    auto_post: 200
  },
  nova: {
    image_generation: 400,
    manga_output: 120,
    image_song: 80,
    auto_post: 800
  }
}

export function canUseFeature(plan: PlanId, feature: string): boolean {
  return PLANS[plan].features.includes(feature)
}

/** 年払いの割引率(2 か月分無料 = 約 16.7%) */
export function annualDiscountRate(plan: PlanId): number {
  const p = PLANS[plan]
  if (p.monthlyJpy === 0) return 0
  return 1 - p.annualJpy / (p.monthlyJpy * 12)
}
