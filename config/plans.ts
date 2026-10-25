/**
 * Novellm のプラン定義(実装用の単一の真実の源)。
 * 金額は税込・JPY。AI は全プラン BYOK(ユーザー自身の API キー)のため、
 * 運営側の AI 原価・クレジット計測は存在しない。
 *
 * プランは「保存容量・同期・アプリ機能」で差別化する。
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
  /** クラウド保存容量(MB)。0 はローカルのみ */
  storageMb: number
  /** 利用可能な機能フラグ */
  features: string[]
  /** Stripe Price ID(環境変数名) */
  stripePriceEnv: string | null
  /** Stripe 年額 Price ID(環境変数名) */
  stripeAnnualPriceEnv: string | null
}

export const PLAN_ORDER: PlanId[] = ['free', 'light', 'medium', 'heavy', 'nova']

const BASE_FEATURES = ['editor', 'local_save', 'file_save', 'markdown_export', 'byok_ai']

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    monthlyJpy: 0,
    annualJpy: 0,
    maxWorks: 2,
    storageMb: 0,
    features: [...BASE_FEATURES, 'revisions_10'],
    stripePriceEnv: null,
    stripeAnnualPriceEnv: null
  },
  light: {
    id: 'light',
    name: 'Light',
    monthlyJpy: 500,
    annualJpy: 5_000,
    maxWorks: null,
    storageMb: 100,
    features: [
      ...BASE_FEATURES,
      'revisions_unlimited',
      'cloud_save',
      'auto_import',
      'setting_check',
      'proofread'
    ],
    stripePriceEnv: 'STRIPE_PRICE_LIGHT',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_LIGHT_ANNUAL'
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    monthlyJpy: 1_980,
    annualJpy: 19_800,
    maxWorks: null,
    storageMb: 500,
    features: [
      ...BASE_FEATURES,
      'revisions_unlimited',
      'cloud_save',
      'auto_import',
      'setting_check',
      'proofread',
      'generate_text',
      'character_simulation',
      'relationship_organize',
      'version_history'
    ],
    stripePriceEnv: 'STRIPE_PRICE_MEDIUM',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_MEDIUM_ANNUAL'
  },
  heavy: {
    id: 'heavy',
    name: 'Heavy',
    monthlyJpy: 5_000,
    annualJpy: 50_000,
    maxWorks: null,
    storageMb: 2_048,
    features: [
      ...BASE_FEATURES,
      'revisions_unlimited',
      'cloud_save',
      'auto_import',
      'setting_check',
      'proofread',
      'generate_text',
      'character_simulation',
      'relationship_organize',
      'version_history',
      'image_generation',
      'cover_art',
      'manga_output',
      'image_song',
      'auto_post'
    ],
    stripePriceEnv: 'STRIPE_PRICE_HEAVY',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_HEAVY_ANNUAL'
  },
  nova: {
    id: 'nova',
    name: 'Nova',
    monthlyJpy: 10_000,
    annualJpy: 100_000,
    maxWorks: null,
    storageMb: 10_240,
    features: [
      ...BASE_FEATURES,
      'revisions_unlimited',
      'cloud_save',
      'auto_import',
      'setting_check',
      'proofread',
      'generate_text',
      'character_simulation',
      'relationship_organize',
      'version_history',
      'image_generation',
      'cover_art',
      'manga_output',
      'image_song',
      'auto_post',
      'bulk_usage',
      'priority_support'
    ],
    stripePriceEnv: 'STRIPE_PRICE_NOVA',
    stripeAnnualPriceEnv: 'STRIPE_PRICE_NOVA_ANNUAL'
  }
}

/** BYOK のレート制限(プラン共通。濫用防止のため) */
export const BYOK_LIMITS = {
  requestsPerMinute: 20,
  concurrentRequests: 2,
  maxInputTokens: 100_000,
  maxOutputTokens: 16_000
} as const

/** 年払いの割引率(2 か月分無料 = 約 16.7%) */
export function annualDiscountRate(plan: PlanId): number {
  const p = PLANS[plan]
  if (p.monthlyJpy === 0) return 0
  return 1 - p.annualJpy / (p.monthlyJpy * 12)
}

export function canUseFeature(plan: PlanId, feature: string): boolean {
  return PLANS[plan].features.includes(feature)
}
