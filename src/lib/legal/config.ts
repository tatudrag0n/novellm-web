/**
 * 法務ページの表示情報。
 * 公開前に Worker の環境変数 LEGAL_* を設定してください(未設定だとプレースホルダーが出ます)。
 */
export const LEGAL_CONFIG = {
  serviceName: "Novellm",
  operatorName: process.env.LEGAL_OPERATOR_NAME ?? "(事業者名を入力してください)",
  address: process.env.LEGAL_ADDRESS ?? "(所在地を入力してください)",
  phone: process.env.LEGAL_PHONE ?? "(電話番号を入力してください)",
  email: process.env.LEGAL_EMAIL ?? "(メールアドレスを入力してください)",
  updatedAt: process.env.LEGAL_UPDATED_AT ?? "2026-10-26",
};
