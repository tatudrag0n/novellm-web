/**
 * OpenAI Chat Completions 形式の任意パラメータの送り方を統一する。
 *
 * reasoning 系モデルは temperature の指定を受け付けず、
 * reasoning_effort と併用すると 400
 * （"temperature is controlled by reasoning_effort for this model"）になる。
 * reasoning_effort は呼び出し側（校正・生成・チャット等）が思考量と
 * トークン消費を抑えるために明示している一方、temperature 0.2 は
 * 出力の安定のための既定値に過ぎないため、両方ある場合は
 * reasoning_effort を優先して temperature を送らない。
 */
export function samplingParams(
  reasoningEffort?: "low" | "medium" | "high",
): Record<string, unknown> {
  if (reasoningEffort) return { reasoning_effort: reasoningEffort };
  return { temperature: 0.2 };
}

/** エラー本文で言及されたら外して再試行してよい任意パラメータ */
const DROPPABLE_PARAMS = [
  "temperature",
  "top_p",
  "presence_penalty",
  "frequency_penalty",
  "stream",
] as const;

/**
 * 400 / 422 のエラー本文から、プロバイダーが拒否した任意パラメータを
 * 特定して外した body を返す。外せるものが無ければ null。
 * 呼び出し側はこれで 1 回だけ再試行する（無限再試行はしない）。
 */
export function fixRejectedChatParams(
  body: Record<string, unknown>,
  rawError: string,
): Record<string, unknown> | null {
  const raw = rawError.toLowerCase();
  const retryBody = { ...body };
  let changed = false;

  // 推論モデルは max_tokens を受け付けず max_completion_tokens を
  // 要求することがある（逆もある）ため、言及されたら名前を入れ替える
  if (/max_tokens|max_completion_tokens/.test(raw)) {
    if ("max_tokens" in retryBody) {
      retryBody.max_completion_tokens = retryBody.max_tokens;
      delete retryBody.max_tokens;
      changed = true;
    } else if ("max_completion_tokens" in retryBody) {
      retryBody.max_tokens = retryBody.max_completion_tokens;
      delete retryBody.max_completion_tokens;
      changed = true;
    }
  }

  if (/temperature/.test(raw) && "temperature" in retryBody) {
    // "temperature is controlled by reasoning_effort" のように両方に
    // 言及するエラーでも、落とすのは temperature 側だけにして
    // reasoning_effort（思考量の制御）は残す
    delete retryBody.temperature;
    changed = true;
  } else if (
    /reasoning_effort|reasoning effort/.test(raw) &&
    "reasoning_effort" in retryBody
  ) {
    delete retryBody.reasoning_effort;
    changed = true;
  }

  // "unsupported parameter: top_p" のような汎用エラーでも、
  // 言及された任意パラメータだけを外す（model / messages は触らない）
  if (/unsupported|unrecognized|unknown parameter|invalid parameter|not supported/.test(raw)) {
    for (const key of DROPPABLE_PARAMS) {
      if (key in retryBody && raw.includes(key)) {
        delete retryBody[key];
        changed = true;
      }
    }
    if ("reasoning_effort" in retryBody && raw.includes("reasoning_effort")) {
      delete retryBody.reasoning_effort;
      changed = true;
    }
  }

  return changed ? retryBody : null;
}
