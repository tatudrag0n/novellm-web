/**
 * 法務ページの表示情報。
 * 事業者情報は Worker の環境変数 LEGAL_* で設定する(未設定の項目は、
 * 個人事業者向けの「請求があれば遅滞なく開示します」表記になる)。
 */
export const LEGAL_CONFIG = {
  serviceName: "Novellm",
  operatorName: process.env.LEGAL_OPERATOR_NAME ?? "",
  representative: process.env.LEGAL_REPRESENTATIVE ?? "",
  address: process.env.LEGAL_ADDRESS ?? "",
  phone: process.env.LEGAL_PHONE ?? "",
  email: process.env.LEGAL_EMAIL ?? "",
  updatedAt: process.env.LEGAL_UPDATED_AT ?? "2026-12-12",
};

/** 未設定の事業者情報を表示するときの文言(個人事業者の開示請求方式) */
export const DISCLOSURE_ON_REQUEST = "請求があれば遅滞なく開示します";

/** 表示用の値。未設定なら開示請求方式の文言を返す */
export function legalValue(value: string): string {
  return value.trim() !== "" ? value : DISCLOSURE_ON_REQUEST;
}
