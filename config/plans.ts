/**
 * Novellm のプラン定義(実装用の単一の真実の源)。
 * 金額は税込・JPY。クレジットはテキスト 1 トークン = 1 を基準とする。
 *
 * 注意: 有料版は商用利用可能な別 AI プロバイダーを利用する前提。
 * クレジット量はプロバイダーの単価確定後に config/ai-pricing.ts と合わせて再調整する。
 */

export type PlanId = 'free' | 'light' | 'medium' | 'heavy' | 'nova'

export interface PlanConfig {
  id: PlanId
  name: string
  /** 月額(税込・円)。0 は無料 */
  monthlyJpy: number
  /** 作品数の上限。null は無制限 */
  maxWorks: number | null
  /** 月間 AI クレジット。0 は AI なし */
  monthlyCredits: number
  /** クラウド保存容量(MB)。0 はローカルのみ */
  storageMb: number
  /** 利用可能な機能フラグ */
  features: string[]
  /** Stripe Price ID(環境変数名) */
  stripePriceEnv: string | null
}

export const PLAN_ORDER: PlanId[] = ['free', 'light', 'medium', 'heavy', 'nova']

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    monthlyJpy: 0,
    maxWorks: 2,
    monthlyCredits: 0,
    storageMb: 0,
    features: ['editor', 'local_save', 'file_save', 'markdown_export', 'revisions_10'],
    stripePriceEnv: null
  },
  light: {
    id: 'light',
    name: 'Light',
    monthlyJpy: 500,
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
    stripePriceEnv: 'STRIPE_PRICE_LIGHT'
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    monthlyJpy: 3_000,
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
    stripePriceEnv: 'STRIPE_PRICE_MEDIUM'
  },
  heavy: {
    id: 'heavy',
    name: 'Heavy',
    monthlyJpy: 10_000,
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
      'image_animation',
      'auto_post'
    ],
    stripePriceEnv: 'STRIPE_PRICE_HEAVY'
  },
  nova: {
    id: 'nova',
    name: 'Nova',
    monthlyJpy: 30_000,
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
      'image_animation',
      'auto_post',
      'bulk_usage',
      'priority_support'
    ],
    stripePriceEnv: 'STRIPE_PRICE_NOVA'
  }
}

/** AI 操作ごとのクレジット消費量 */
export const CREDIT_COSTS = {
  textToken: 1,
  image: 20_000,
  mangaPage: 80_000,
  imageSong: 50_000,
  imageAnimationSecond: 10_000,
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
    image_animation: 300,
    auto_post: 200
  },
  nova: {
    image_generation: 400,
    manga_output: 120,
    image_song: 80,
    image_animation: 1_200,
    auto_post: 800
  }
}

export function canUseFeature(plan: PlanId, feature: string): boolean {
  return PLANS[plan].features.includes(feature)
}
