import { describe, expect, it } from "vitest";
import {
  generateRecoveryCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
} from "./recovery";

describe("recovery codes", () => {
  it("XXXX-XXXX-XXXX 形式で生成される", () => {
    expect(generateRecoveryCode()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it("10 件生成して重複しない", () => {
    const codes = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
  });

  it("小文字・空白・ハイフンを正規化する", () => {
    expect(normalizeRecoveryCode(" abcd-efgh jklm ")).toBe("ABCDEFGHJKLM");
  });

  it("表記ゆれがあっても同じハッシュになる", async () => {
    const a = await hashRecoveryCode("ABCD-EFGH-JKLM");
    const b = await hashRecoveryCode("abcd efgh jklm");
    const c = await hashRecoveryCode("ABCD-EFGH-JKLN");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
