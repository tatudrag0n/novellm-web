import { describe, expect, it } from "vitest";
import {
  detectPasskeyBlocker,
  normalizeTransports,
  parseStoredTransports,
  serverErrorMessage,
} from "./client";

const secure = { isSecureContext: true, hasPublicKeyCredential: true, hostname: "novellm.mct-official.com" };

describe("detectPasskeyBlocker", () => {
  it("https でない URL は開き直しを促す", () => {
    const text = detectPasskeyBlocker({ ...secure, isSecureContext: false }, {});
    expect(text).toContain("https://");
    expect(text).toContain("novellm.mct-official.com");
  });

  it("PublicKeyCredential が無いブラウザは対応ブラウザを案内する", () => {
    expect(detectPasskeyBlocker({ ...secure, hasPublicKeyCredential: false }, {})).toContain("対応していません");
  });

  it("userVerification が required のときは端末の画面ロックを確認させる", () => {
    expect(detectPasskeyBlocker(secure, { userVerification: "required" })).toContain("画面ロック");
  });

  it("条件が揃っていれば何も返さない", () => {
    expect(detectPasskeyBlocker(secure, { userVerification: "preferred" })).toBeNull();
    expect(detectPasskeyBlocker(secure, {})).toBeNull();
  });
});

describe("normalizeTransports", () => {
  it("既知の値だけを残す", () => {
    expect(normalizeTransports(["internal", "hybrid", "bogus", 1])).toEqual(["internal", "hybrid"]);
  });

  it("配列でない値は空配列にする", () => {
    expect(normalizeTransports(undefined)).toEqual([]);
    expect(normalizeTransports("internal")).toEqual([]);
  });
});

describe("parseStoredTransports", () => {
  it("保存済みの JSON を復元する", () => {
    expect(parseStoredTransports('["internal","usb"]')).toEqual(["internal", "usb"]);
  });

  it("壊れた JSON でも例外にせず空配列を返す", () => {
    expect(parseStoredTransports("[broken")).toEqual([]);
    expect(parseStoredTransports(null)).toEqual([]);
  });
});

describe("serverErrorMessage", () => {
  it("サーバーの error 文字列を優先する", () => {
    expect(serverErrorMessage({ error: "このメールアドレスのパスキーが登録されていません" }, "既定")).toBe(
      "このメールアドレスのパスキーが登録されていません",
    );
  });

  it("error が無ければ既定文言を返す", () => {
    expect(serverErrorMessage({}, "既定")).toBe("既定");
    expect(serverErrorMessage("text", "既定")).toBe("既定");
    expect(serverErrorMessage({ error: "" }, "既定")).toBe("既定");
  });
});
