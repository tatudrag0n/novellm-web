/**
 * ベータ期間中の機能ゲート(fail-closed)。
 *
 * 有料プランと運営 AI は、対応する環境変数を明示的に "true" に
 * 設定したときだけ有効になる。Stripe / 運営 AI の環境変数が
 * 設定されているだけでは稼働しない(表示と実態の食い違い防止)。
 * 有料販売・運営 AI を開始するときは、表示(料金・規約・特商法)を
 * 先に切り替えてからフラグを立てること。
 */
export function paidPlansEnabled(): boolean {
  return process.env.NOVELLM_PAID_PLANS_ENABLED === "true";
}

export function systemAiEnabled(): boolean {
  return process.env.NOVELLM_SYSTEM_AI_ENABLED === "true";
}
