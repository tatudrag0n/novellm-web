import { describe, expect, it } from "vitest";
import { passkeyErrorMessage } from "./messages";

const domError = (name: string, message: string) => Object.assign(new Error(message), { name });

describe("passkeyErrorMessage", () => {
  it("NotAllowedError は原因を特定せず行動を促す文言にする", () => {
    const text = passkeyErrorMessage(
      domError(
        "NotAllowedError",
        "The operation either timed out or was not allowed. See: https://www.w3.org/TR/webauthn-2/#sctn-privacy-considerations-client.",
      ),
    );
    expect(text).toContain("取り消されたか、時間切れ");
    expect(text).not.toContain("w3.org");
    expect(text).not.toContain("NotAllowedError");
  });

  it("SecurityError は URL の確認を促す", () => {
    expect(passkeyErrorMessage(domError("SecurityError", "raw"))).toContain("https://");
  });

  it("InvalidStateError はログインへの誘導にする", () => {
    expect(passkeyErrorMessage(domError("InvalidStateError", "raw"))).toContain("ログイン");
  });

  it("サーバーが返した日本語メッセージはそのまま通す", () => {
    expect(
      passkeyErrorMessage(new Error("このメールアドレスのパスキーが登録されていません")),
    ).toBe("このメールアドレスのパスキーが登録されていません");
  });

  it("メッセージが無い場合は既定文言を返す", () => {
    expect(passkeyErrorMessage(undefined)).toBe("パスキーの処理に失敗しました。");
  });
});
