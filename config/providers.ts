/**
 * BYOK プロバイダーのプリセット定義。
 * Web 版の AI 設定画面で「サービスを選ぶ → base URL・モデルを自動入力」に使う。
 *
 * protocol:
 *   openai_chat        … POST /chat/completions(OpenAI 互換)
 *   anthropic_messages … POST /messages(Anthropic 互換)
 *   openai_responses   … POST /responses(OpenAI Responses)
 *   openai_images      … POST /images/generations(OpenAI 画像)
 *   openrouter_images  … POST /images(OpenRouter 画像)
 */

export type ProviderProtocol =
  | 'openai_chat'
  | 'anthropic_messages'
  | 'openai_responses'
  | 'openai_images'
  | 'openrouter_images'

export type ProviderKind = 'text' | 'image'

export interface ProviderPreset {
  id: string
  label: string
  kind: ProviderKind
  baseUrl: string
  protocol: ProviderProtocol
  models: string[]
  description: string
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'opencode-go',
    label: 'OpenCode Go',
    kind: 'text',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    protocol: 'openai_chat',
    models: ['deepseek-v4.1-flash', 'kimi-k3', 'glm-5.3', 'mimo-v2.5-pro'],
    description:
      'OpenCode Go サブスクリプションの API キーで利用。OpenAI 互換モデル(DeepSeek / Kimi / GLM / MiMo)に対応。Claude Haiku 等の Anthropic 系は /messages のため別途アダプターが必要'
  },
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'text',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'openai_chat',
    models: ['gpt-4o-mini'],
    description: 'OpenAI 直接契約'
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    kind: 'text',
    baseUrl: 'https://api.anthropic.com/v1',
    protocol: 'anthropic_messages',
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    description: 'Anthropic 直接契約。Messages API を使用'
  },
  {
    id: 'google-gemini',
    label: 'Google Gemini',
    kind: 'text',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    protocol: 'openai_chat',
    models: ['gemini-3.8-flash'],
    description: 'Google AI Studio の API キーで利用。Gemini API の OpenAI 互換エンドポイントを使用'
  },
  {
    id: 'mistral',
    label: 'Mistral',
    kind: 'text',
    baseUrl: 'https://api.mistral.ai/v1',
    protocol: 'openai_chat',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest'],
    description: 'Mistral AI 直接契約。公式 API（Chat Completions）を使用。無料モードは API 利用枠がない場合があるため、Mistral 側で API 利用が有効なキーが必要です'
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    kind: 'text',
    baseUrl: 'https://api.x.ai/v1',
    protocol: 'openai_chat',
    models: ['grok-4.7', 'grok-4'],
    description: 'xAI 直接契約。OpenAI 互換の Chat Completions API を使用'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    kind: 'text',
    baseUrl: 'https://api.deepseek.com/v1',
    protocol: 'openai_chat',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro'],
    description: 'DeepSeek 直接契約。OpenAI 互換 API を使用'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'text',
    baseUrl: 'https://openrouter.ai/api/v1',
    protocol: 'openai_chat',
    models: [],
    description: '多数のモデルを 1 キーで経由。モデルは「組織名/モデル名」形式'
  },
  {
    id: 'lmstudio',
    label: 'LM Studio(ローカル)',
    kind: 'text',
    baseUrl: 'http://127.0.0.1:1234/v1',
    protocol: 'openai_chat',
    models: [],
    description: 'PC 内の LM Studio サーバ。API キーは任意の文字列'
  },
  {
    id: 'ollama',
    label: 'Ollama(ローカル)',
    kind: 'text',
    baseUrl: 'http://127.0.0.1:11434/v1',
    protocol: 'openai_chat',
    models: [],
    description: 'PC 内の Ollama サーバ。API キーは任意の文字列'
  },
  {
    id: 'openai-image',
    label: 'OpenAI Images',
    kind: 'image',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'openai_images',
    models: ['gpt-image-1'],
    description: 'OpenAI の画像生成。/images/generations を使用'
  },
  {
    id: 'openrouter-image',
    label: 'OpenRouter Images',
    kind: 'image',
    baseUrl: 'https://openrouter.ai/api/v1',
    protocol: 'openrouter_images',
    models: [
      'google/gemini-3.1-flash-image-preview',
      'google/gemini-2.5-flash-image',
      'openai/gpt-image-1'
    ],
    description:
      'OpenRouter の Image API(/images)。1 キーで複数の画像モデルを利用できる'
  }
]

export function findProviderPreset(baseUrl: string): ProviderPreset | null {
  let normalized = baseUrl.replace(/\/+$/, '').toLowerCase()
  // 一時期のプリセットで保存された Mistral の OpenAI 互換プレビューパスも同じプリセットとして扱う
  if (normalized === 'https://api.mistral.ai/openai/v1') normalized = 'https://api.mistral.ai/v1'
  if (normalized === '') return null
  return (
    PROVIDER_PRESETS.find(
      (p) => p.baseUrl.replace(/\/+$/, '').toLowerCase() === normalized
    ) ?? null
  )
}
