/**
 * AI 単価の参考表(2026 年 10 月時点の公開単価を円換算)。
 * BYOK のため運営の原価計算には使わないが、ユーザーへの「推定 API 利用料」表示に使う。
 *
 * 単位: JPY。テキストは 100 万トークンあたり、画像等は 1 件あたり。
 * USD→JPY は 155 円で換算(実運用では為替レートを設定値にする)。
 */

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
}

/** 参考単価。プロバイダーの料金改定に合わせて更新する */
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
    // DeepSeek V4.1 Flash: $0.30 / $1.20 per 1M(ピーク時)
    'deepseek-v4.1-flash': { inputPerMillionJpy: 46.5, outputPerMillionJpy: 186 }
  },
  imagePerUnitJpy: {
    // Black Forest Labs FLUX 3 Image: $0.048 / 1K
    'flux-3-image': 7.44,
    // FLUX 3 Image Klein: $0.009 / 1K
    'flux-3-image-klein': 1.395,
    // FLUX.2 [pro]: $0.03 / MP
    'flux-2-pro': 4.65
  }
}

/** テキスト 1 回あたりの推定利用料(円)。ユーザーへの目安表示用 */
export function estimateTextCostJpy(
  model: string,
  inputTokens: number,
  outputTokens: number
): number | null {
  const p = AI_PRICING.text[model]
  if (!p) return null
  return (inputTokens * p.inputPerMillionJpy + outputTokens * p.outputPerMillionJpy) / 1_000_000
}

/** 画像 1 枚あたりの推定利用料(円) */
export function estimateImageCostJpy(model: string, count = 1): number | null {
  const unit = AI_PRICING.imagePerUnitJpy[model]
  if (!unit) return null
  return unit * count
}
