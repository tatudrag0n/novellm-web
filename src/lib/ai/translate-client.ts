"use client";

import { callAiEndpoint } from "./client-executor";

interface TranslateResponse {
  text?: string;
  error?: string;
}

/** 英訳 API のエラーを日本語のメッセージへ寄せる。 */
function toUserMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const message = raw.trim();
  if (message === "") return "英訳に失敗しました";
  if (/401|ログインが必要|UNAUTHENTICATED/i.test(message)) {
    return "ログインの有効期限が切れました。ページを再読み込みしてからお試しください。";
  }
  if (/RATE_LIMITED|リクエストが多すぎ/i.test(message)) {
    return "実行が集中しています。少し待ってからお試しください。";
  }
  if (/Failed to fetch|NetworkError|Load failed|network error/i.test(message)) {
    return "通信に失敗しました。接続を確認してください。";
  }
  if (/abort|timeout|タイムアウト/i.test(message)) {
    return "英訳がタイムアウトしました。もう一度お試しください。";
  }
  // サーバー側のメッセージは日本語なのでそのまま見せる
  if (/[ぁ-んァ-ヶ一-龠]/.test(message)) return message;
  // プロバイダー側の HTTP エラーは「次に何をすればよいか」が分かる文言にする
  if (/HTTP 401|HTTP 403|unauthorized|invalid.?api.?key/i.test(message)) {
    return `英訳に失敗しました: AIのAPIキーが無効か権限がありません。設定 → AI設定 でキーを確認してください(${message})`;
  }
  if (/HTTP 404|HTTP 422|not found|model/i.test(message)) {
    return `英訳に失敗しました: AIのモデル名またはURLが正しくない可能性があります。設定 → AI設定 で使用中のプロバイダーを確認してください(${message})`;
  }
  if (/HTTP 429|rate.?limit/i.test(message)) {
    return `英訳に失敗しました: AIのレート制限に達しました。しばらく待ってから再試行してください(${message})`;
  }
  return `英訳に失敗しました: ${message}`;
}

/**
 * 選択範囲を英語へ翻訳する(ツールバーから 1 関数で呼べるクライアントヘルパー)。
 *
 * - `/api/ai/translate` を叩く
 * - プロバイダーがクライアント実行を要求した場合(Sarashina / ローカル LLM)は
 *   AiPanel と同じく client-executor 経由で実行し、結果を再送する
 * - 失敗時は必ず日本語のメッセージを持つ Error を投げる
 *
 * @example
 * const translated = await requestEnglishTranslation(selectedText);
 * editor.chain().focus().insertContent(translated).run();
 */
export async function requestEnglishTranslation(text: string): Promise<string> {
  const source = (text ?? "").trim();
  if (source === "") throw new Error("翻訳する本文がありません");

  try {
    const data = await callAiEndpoint<TranslateResponse>("/api/ai/translate", { text: source });
    const translated = typeof data?.text === "string" ? data.text.trim() : "";
    if (translated === "") throw new Error(data?.error ?? "英訳の結果が空でした");
    return translated;
  } catch (e) {
    throw new Error(toUserMessage(e));
  }
}
