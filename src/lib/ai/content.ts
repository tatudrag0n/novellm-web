/**
 * OpenAI 互換 API の `message.content` を文字列へ正規化する。
 *
 * 多くのプロバイダーは文字列を返すが、OpenRouter 系ゲートウェイや
 * 一部のローカル LLM サーバー、新しい OpenAI モデルは配列形式
 * (`[{ type: "text", text: "..." }]`) で返すことがある。
 * 文字列前提で `.trim()` すると "trim is not a function" で落ちるため、
 * ここで必ず文字列へ変換する。クライアント / サーバー両方から使う純粋関数。
 */
export function messageContentToString(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const text = (part as { text?: unknown }).text;
          if (typeof text === "string") return text;
        }
        return "";
      })
      .join("");
  }
  return "";
}
