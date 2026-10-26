export type PlanId = "free" | "light" | "medium" | "heavy" | "nova";
export type BillingInterval = "month" | "year";
export type Feature = "settings_library" | "generate";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  monthly: number;
  yearly: number;
  worksLimit: number | null;
  revisionsLimit: number | null;
  features: Feature[];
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
    tagline: "まずは試す",
    highlights: [
      "作品 2 件まで",
      "保存履歴 10 件",
      "本文エディタ(ルビ・圏点)",
      "BYOK の AI 校正・設定チェック",
    ],
  },
  light: {
    id: "light",
    name: "Light",
    monthly: 500,
    yearly: 5_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library"],
    tagline: "クラウド保存と設定集",
    highlights: [
      "作品数・保存履歴が無制限",
      "設定集 + AI 自動振り分け",
      "BYOK の AI 校正・設定チェック",
    ],
  },
  medium: {
    id: "medium",
    name: "Medium",
    monthly: 1_980,
    yearly: 19_800,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "generate"],
    tagline: "AI 執筆支援まで",
    highlights: ["Light のすべて", "AI 本文生成", "今後:相関整理・バージョン履歴"],
  },
  heavy: {
    id: "heavy",
    name: "Heavy",
    monthly: 5_000,
    yearly: 50_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "generate"],
    tagline: "制作を広げる",
    highlights: ["Medium のすべて", "今後:人物画像・表紙・投稿連携"],
  },
  nova: {
    id: "nova",
    name: "Nova",
    monthly: 10_000,
    yearly: 100_000,
    worksLimit: null,
    revisionsLimit: null,
    features: ["settings_library", "generate"],
    tagline: "大容量・優先サポート",
    highlights: ["Heavy のすべて", "大容量", "優先サポート"],
  },
};

export const FEATURE_LABELS: Record<Feature, string> = {
  settings_library: "設定集・AI 自動振り分け",
  generate: "AI 本文生成",
};

export const FEATURE_MIN_PLAN: Record<Feature, PlanId> = {
  settings_library: "light",
  generate: "medium",
};

export function planRank(plan: PlanId): number {
  return PLAN_ORDER.indexOf(plan);
}

export function hasFeature(plan: PlanId, feature: Feature): boolean {
  return PLANS[plan].features.includes(feature);
}

export function planPrice(plan: PlanId, interval: BillingInterval): number {
  return interval === "month" ? PLANS[plan].monthly : PLANS[plan].yearly;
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
