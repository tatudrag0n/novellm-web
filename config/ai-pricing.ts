/**
 * AI 原価テーブル(2026 年 10 月時点の公開単価を円換算)。
 * 有料版で採用するプロバイダーの単価が変わったら、このファイルだけを更新する。
 *
 * 単位: JPY。テキストは 100 万トークンあたり、画像等は 1 件あたり。
 * USD→JPY は 155 円で換算(実運用では為替レートを設定値にする)。
 */

import { CREDIT_JPY } from './plans'

export const USD_JPY = 155

export interface TokenPricing {
  /** 入力 100 万トークンあたりの円 */
  inputPerMillionJpy: number
  /** 出力 100 万トークンあたりの円 */
  outputPerMillionJpy: number
}

export interface AiPricing {
  text: Record<string, TokenPricing>
  imagePerUnitJpy: Record<string, number>
  musicPerUnitJpy: number
  autoPostPerUnitJpy: number
}

/** 実プロバイダーの料金表に合わせて更新すること */
export const AI_PRICING: AiPricing = {
  text: {
    // Anthropic Claude Haiku 5.5: $0.10 / $0.50 per 1M
    'claude-haiku-5.5': { inputPerMillionJpy: 15.5, outputPerMillionJpy: 77.5 },
    // OpenAI GPT-6 Luna: $0.10 / $0.50 per 1M
    'gpt-6-luna': { inputPerMillionJpy: 15.5, outputPerMillionJpy: 77.5 },
    // Anthropic Claude Sonnet 5.5: $2 / $10 per 1M
    'claude-sonnet-5.5': { inputPerMillionJpy: 310, outputPerMillionJpy: 1_550 },
    // Google Gemini 3.8 Flash: $0.75 / $3.75 per 1M
    'gemini-3.8-flash': { inputPerMillionJpy: 116.25, outputPerMillionJpy: 581.25 },
    // DeepSeek V4.1 Flash: $0.30 / $1.20 per 1M(ピーク時。オフピークは半額)
    'deepseek-v4.1-flash': { inputPerMillionJpy: 46.5, outputPerMillionJpy: 186 }
  },
  imagePerUnitJpy: {
    // Black Forest Labs FLUX 3 Image: $0.048 / 1K
    'flux-3-image': 7.44,
    // FLUX 3 Image Klein: $0.009 / 1K
    'flux-3-image-klein': 1.395,
    // FLUX.2 [pro]: $0.03 / MP
    'flux-2-pro': 4.65
  },
  musicPerUnitJpy: 30,
  autoPostPerUnitJpy: 0
}

/** テキスト 1 回あたりの原価(円) */
export function textCostJpy(model: string, inputTokens: number, outputTokens: number): number {
  const p = AI_PRICING.text[model]
  if (!p) throw new Error(`未定義のテキストモデル: ${model}`)
  return (inputTokens * p.inputPerMillionJpy + outputTokens * p.outputPerMillionJpy) / 1_000_000
}

/**
 * テキスト 1 回あたりのクレジット消費量。
 * 1 クレジット = CREDIT_JPY 円の原価として切り上げる。
 */
export function textCredits(model: string, inputTokens: number, outputTokens: number): number {
  return Math.ceil(textCostJpy(model, inputTokens, outputTokens) / CREDIT_JPY)
}

/** 画像 1 枚あたりのクレジット消費量 */
export function imageCredits(model: string, count = 1): number {
  const unit = AI_PRICING.imagePerUnitJpy[model]
  if (!unit) throw new Error(`未定義の画像モデル: ${model}`)
  return Math.ceil((unit * count) / CREDIT_JPY)
}

/** モデル別のクレジット単価(1 トークンあたり)。UI の見積り表示用 */
export function creditsPerToken(model: string): number {
  const p = AI_PRICING.text[model]
  if (!p) throw new Error(`未定義のテキストモデル: ${model}`)
  // 入出力の平均的な比率(3:1)で概算
  const blended = (p.inputPerMillionJpy * 3 + p.outputPerMillionJpy) / 4
  return blended / 1_000_000 / CREDIT_JPY
}
