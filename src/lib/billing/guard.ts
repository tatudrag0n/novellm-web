import { FEATURE_LABELS, FEATURE_MIN_PLAN, PLANS, type Feature } from "./plans";
import { canUseFeature } from "./store";

export class PlanRequiredError extends Error {
  code = "PLAN_REQUIRED";

  constructor(feature: Feature) {
    super(
      `${FEATURE_LABELS[feature]} は ${PLANS[FEATURE_MIN_PLAN[feature]].name} プラン以上で利用できます`,
    );
    this.name = "PlanRequiredError";
  }
}

export async function assertFeature(userId: string, feature: Feature): Promise<void> {
  if (!(await canUseFeature(userId, feature))) {
    throw new PlanRequiredError(feature);
  }
}
