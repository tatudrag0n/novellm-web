/**
 * AI 原価テーブル(プレースホルダー)。
 * 有料版で採用するプロバイダーの単価が確定したら、このファイルだけを更新する。
 *
 * 単位: JPY。テキストは 100 万トークンあたり、画像等は 1 件あたり。
 */

export interface TokenPricing {
  /** 入力 100 万トークンあたりの円 */
  inputPerMillionJpy: number
  /** 出力 100 万トークンあたりの円 */
  outputPerMillionJpy: number
}

export interface AiPricing {
  text: TokenPricing
  imagePerUnitJpy: number
  mangaPagePerUnitJpy: number
  musicPerUnitJpy: number
  animationPerSecondJpy: number
  autoPostPerUnitJpy: number
}

/** 仮の単価。実プロバイダーの料金表に合わせて必ず更新すること */
export const AI_PRICING: AiPricing = {
  text: { inputPerMillionJpy: 50, outputPerMillionJpy: 150 },
  imagePerUnitJpy: 4,
  mangaPagePerUnitJpy: 20,
  musicPerUnitJpy: 30,
  animationPerSecondJpy: 8,
  autoPostPerUnitJpy: 0
}

/** テキスト 1 回あたりの原価(円) */
export function textCostJpy(inputTokens: number, outputTokens: number): number {
  const p = AI_PRICING.text
  return (inputTokens * p.inputPerMillionJpy + outputTokens * p.outputPerMillionJpy) / 1_000_000
}

/** 画像 1 枚あたりの原価(円) */
export function imageCostJpy(count: number): number {
  return count * AI_PRICING.imagePerUnitJpy
}
