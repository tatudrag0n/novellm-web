/**
 * WebAuthn の失敗を、利用者が次に取れる行動が分かる日本語に変換する。
 *
 * ブラウザが返す "The operation either timed out or was not allowed." は
 * 原因(キャンセル / タイムアウト / 該当パスキー無し / 認証器無し)を区別しない
 * 汎用の NotAllowedError なので、こちらで補足する。
 */
export function passkeyErrorMessage(error: unknown): string {
  const e = error as { name?: string; message?: string } | null;
  switch (e?.name) {
    case "NotAllowedError":
      return "パスキーの操作が取り消されたか、時間切れになりました。この端末・このブラウザにパスキーが保存されているか確認してください(別のブラウザやアプリ内ブラウザでは見つかりません)。";
    case "SecurityError":
      return "この URL ではパスキーを使えません。https:// で始まる URL か、http://localhost で開いてください。";
    case "InvalidStateError":
      return "この端末のパスキーは登録済みです。「ログイン」タブから入り直してください。";
    case "AbortError":
      return "パスキーの操作が中断されました。もう一度お試しください。";
    case "ConstraintError":
      return "この端末の認証器が条件を満たしていません。画面ロック(PIN・生体認証)の設定を確認してください。";
    case "NotSupportedError":
      return "このブラウザはパスキーに対応していません。Chrome / Edge / Safari の最新版でお試しください。";
    default:
      return e?.message !== undefined && e.message !== ""
        ? e.message
        : "パスキーの処理に失敗しました。";
  }
}
