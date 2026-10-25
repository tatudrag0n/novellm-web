/**
 * BYOK プロバイダーのプリセット定義。
 * Web 版の AI 設定画面で「サービスを選ぶ → base URL・モデルを自動入力」に使う。
 *
 * protocol:
 *   openai_chat        … POST /chat/completions(OpenAI 互換)
 *   anthropic_messages … POST /messages(Anthropic 互換)
 *   openai_responses   … POST /responses(OpenAI Responses)
 */

export type ProviderProtocol = 'openai_chat' | 'anthropic_messages' | 'openai_responses'

export interface ProviderPreset {
  id: string
  label: string
  baseUrl: string
  protocol: ProviderProtocol
  models: string[]
  description: string
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'opencode-go',
    label: 'OpenCode Go',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    protocol: 'openai_chat',
    models: ['deepseek-v4.1-flash', 'kimi-k3', 'glm-5.3', 'mimo-v2.5-pro'],
    description:
      'OpenCode Go サブスクリプションの API キーで利用。OpenAI 互換モデル(DeepSeek / Kimi / GLM / MiMo)に対応。Claude Haiku 等の Anthropic 系は /messages のため別途アダプターが必要'
  },
  {
    id: 'sarashina',
    label: 'Sarashina',
    baseUrl: 'https://api.sarashina.ai/v1',
    protocol: 'openai_chat',
    models: ['sarashina3-mini', 'sarashina3-nano'],
    description: 'SB Intuitions の国産モデル。API キーは Sarashina コンソールから発行'
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'openai_chat',
    models: ['gpt-4o-mini'],
    description: 'OpenAI 直接契約'
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    protocol: 'anthropic_messages',
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    description: 'Anthropic 直接契約。Messages API を使用'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    protocol: 'openai_chat',
    models: [],
    description: '多数のモデルを 1 キーで経由。モデルは「組織名/モデル名」形式'
  },
  {
    id: 'lmstudio',
    label: 'LM Studio(ローカル)',
    baseUrl: 'http://127.0.0.1:1234/v1',
    protocol: 'openai_chat',
    models: [],
    description: 'PC 内の LM Studio サーバ。API キーは任意の文字列'
  },
  {
    id: 'ollama',
    label: 'Ollama(ローカル)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    protocol: 'openai_chat',
    models: [],
    description: 'PC 内の Ollama サーバ。API キーは任意の文字列'
  }
]

export function findProviderPreset(baseUrl: string): ProviderPreset | null {
  const normalized = baseUrl.replace(/\/+$/, '').toLowerCase()
  if (normalized === '') return null
  return (
    PROVIDER_PRESETS.find(
      (p) => p.baseUrl.replace(/\/+$/, '').toLowerCase() === normalized
    ) ?? null
  )
}
