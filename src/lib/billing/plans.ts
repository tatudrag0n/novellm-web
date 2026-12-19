import {
  BETA_AI_MAX_INPUT_CHARS,
  BETA_FULL_ACCESS,
  BETA_IMAGES_PER_MONTH,
} from "@/lib/beta-access";

export type PlanId = "free" | "light" | "medium" | "heavy" | "nova";
export type BillingInterval = "month" | "year";
export type Feature = "settings_library" | "generate" | "voice_input" | "image_generation";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  monthly: number;
  yearly: number;
  worksLimit: number | null;
  revisionsLimit: number | null;
  features: Feature[];
  /** AI 呼び出しの上限(回/分) */
  aiRequestsPerMinute: number;
  /** 1 回の AI 入力に渡す最大文字数 */
  aiMaxInputChars: number;
  /** 月あたりのテキストトークン上限 */
  aiTextTokensPerMonth: number;
  /** 月あたりの画像生成枚数 */
  aiImagesPerMonth: number;
  tagline: string;
  highlights: string[];
}

export const PLAN_ORDER: PlanId[] = ["free", "light", "medium", "heavy", "nova"];

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    monthly: 0,
    yearly: 0,
    worksLimit: 2,
    revisionsLimit: 10,
    features: [],
    aiRequestsPerMinute: 10,
    aiMaxInputChars: 15_000,
    aiTextTokensPerMonth: 0,
    aiImagesPerMonth: 0,
    tagline: "まずは試す",
    highlights: [
      "作品 2 件まで",
      "保存履歴 10 件",
      "本文エディタ(ルビ・圏点)",
      "BYOK の AI 校正・設定チェック",
      "BYOK の AI チャット・会話シミュレーション",
      "着せ替え10種（ベータ期間中の登録で限定テーマ付き）・レイアウト編集",
    ],
  },
  light: {
    id: "light",
    name: "Light",
    monthly: 500,
    yearly: 5_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "voice_input"],
    aiRequestsPerMinute: 20,
    aiMaxInputChars: 30_000,
    aiTextTokensPerMonth: 200_000,
    aiImagesPerMonth: 0,
    tagline: "クラウド保存・設定集・音声入力",
    highlights: [
      "作品数・保存履歴が無制限",
      "設定集 + AI 自動振り分け",
      "音声入力",
    ],
  },
  medium: {
    id: "medium",
    name: "Medium",
    monthly: 1_980,
    yearly: 19_800,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "voice_input", "generate"],
    aiRequestsPerMinute: 30,
    aiMaxInputChars: 60_000,
    aiTextTokensPerMonth: 800_000,
    aiImagesPerMonth: 5,
    tagline: "AI 執筆支援まで",
    highlights: [
      "Light のすべて",
      "AI 本文生成",
    ],
  },
  heavy: {
    id: "heavy",
    name: "Heavy",
    monthly: 5_000,
    yearly: 50_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "voice_input", "generate", "image_generation"],
    aiRequestsPerMinute: 40,
    aiMaxInputChars: 120_000,
    aiTextTokensPerMonth: 2_000_000,
    aiImagesPerMonth: 20,
    tagline: "表紙・キャラクター画像まで",
    highlights: [
      "Medium のすべて",
      "表紙絵の AI 生成",
      "キャラクター画像の AI 生成",
    ],
  },
  nova: {
    id: "nova",
    name: "Nova",
    monthly: 10_000,
    yearly: 100_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "voice_input", "generate", "image_generation"],
    aiRequestsPerMinute: 60,
    aiMaxInputChars: 200_000,
    aiTextTokensPerMonth: 5_000_000,
    aiImagesPerMonth: 50,
    tagline: "大容量・優先サポート",
    highlights: [
      "Heavy のすべて",
      "大容量・優先サポート",
    ],
  },
};

export const FEATURE_LABELS: Record<Feature, string> = {
  settings_library: "設定集・AI 自動振り分け",
  generate: "AI 本文生成",
  voice_input: "音声入力",
  image_generation: "表紙・キャラクター画像の生成",
};

export const FEATURE_MIN_PLAN: Record<Feature, PlanId> = {
  settings_library: "light",
  generate: "medium",
  voice_input: "light",
  image_generation: "heavy",
};

export function planRank(plan: PlanId): number {
  return PLAN_ORDER.indexOf(plan);
}

/**
 * 機能が使えるかどうか。ベータ期間中(BETA_FULL_ACCESS)は
 * プランによらず全機能を解放する。AI は BYOK のみで動くため
 * 運営側に AI コストは発生しない。
 */
export function hasFeature(
  plan: PlanId,
  feature: Feature,
  betaFullAccess: boolean = BETA_FULL_ACCESS,
): boolean {
  if (betaFullAccess) return true;
  return PLANS[plan].features.includes(feature);
}

/** 作品数上限に達したときの案内文。ベータ中は購入できないプランへ誘導しない */
export function worksLimitMessage(
  plan: PlanId,
  limit: number,
  betaFullAccess: boolean = BETA_FULL_ACCESS,
): string {
  if (betaFullAccess) {
    return `ベータ期間中は作品 ${limit} 件までです。不要な作品を削除してからお試しください。`;
  }
  return `${PLANS[plan].name} プランは作品 ${limit} 件までです。プランをアップグレードしてください。`;
}

export function planPrice(plan: PlanId, interval: BillingInterval): number {
  return interval === "month" ? PLANS[plan].monthly : PLANS[plan].yearly;
}

/**
 * プランごとの AI 利用上限。
 * ベータ期間中は入力文字数と画像枚数を全プランで底上げする。
 * 回/分のレート制限は Workers 無料枠と悪用対策のため据え置く。
 * textTokensPerMonth は運営 AI の月次枠で、ベータ中は運営 AI 自体を
 * 提供しないため変更しない(BYOK はこの枠を使わない)。
 */
export function aiLimits(
  plan: PlanId,
  betaFullAccess: boolean = BETA_FULL_ACCESS,
): {
  requestsPerMinute: number;
  maxInputChars: number;
  textTokensPerMonth: number;
  imagesPerMonth: number;
} {
  const base = PLANS[plan];
  if (!betaFullAccess) {
    return {
      requestsPerMinute: base.aiRequestsPerMinute,
      maxInputChars: base.aiMaxInputChars,
      textTokensPerMonth: base.aiTextTokensPerMonth,
      imagesPerMonth: base.aiImagesPerMonth,
    };
  }
  return {
    requestsPerMinute: base.aiRequestsPerMinute,
    maxInputChars: Math.max(base.aiMaxInputChars, BETA_AI_MAX_INPUT_CHARS),
    textTokensPerMonth: base.aiTextTokensPerMonth,
    imagesPerMonth: Math.max(base.aiImagesPerMonth, BETA_IMAGES_PER_MONTH),
  };
}

/** Stripe の Price ID を環境変数から引く */
export function priceIdFor(plan: PlanId, interval: BillingInterval): string | null {
  const key = `STRIPE_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`;
  return process.env[key] ?? null;
}

export function isPaidPlan(plan: string): plan is Exclude<PlanId, "free"> {
  return plan === "light" || plan === "medium" || plan === "heavy" || plan === "nova";
}

export function asPlanId(value: unknown): PlanId {
  return typeof value === "string" && (PLAN_ORDER as string[]).includes(value)
    ? (value as PlanId)
    : "free";
}
