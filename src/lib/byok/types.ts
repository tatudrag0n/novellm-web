/** クライアント・サーバー共通の BYOK 型定義 */

export type ProviderProtocol = "openai_chat" | "anthropic_messages" | "openai_responses";

export interface ProviderRecord {
  id: string;
  provider: string;
  label: string;
  baseUrl: string;
  model: string;
  protocol: ProviderProtocol;
  keyMask: string;
  updatedAt: string;
}

export interface ProviderWithKey extends ProviderRecord {
  apiKey: string;
}
