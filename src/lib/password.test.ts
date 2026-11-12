import { describe, expect, it } from "vitest";
import { hashPassword, validPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("validates password bounds without trimming", () => {
    expect(validPassword("a".repeat(11))).toBe(false);
    expect(validPassword("a".repeat(12))).toBe(true);
    expect(validPassword("a".repeat(128))).toBe(true);
    expect(validPassword("a".repeat(129))).toBe(false);
    expect(validPassword(null)).toBe(false);
  });
  it("uses independent salts and verifies only the correct password", async () => {
    const password = "correct horse battery staple";
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).not.toBe(second);
    expect(first).not.toContain(password);
    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword("incorrect password", first)).toBe(false);
    expect(await verifyPassword(password + " ", first)).toBe(false);
  }, 15000);
  it("rejects malformed hashes and unsupported iteration counts", async () => {
    const password = "correct horse battery staple";
    const stored = await hashPassword(password);
    expect(await verifyPassword(password, stored.replace("600000", "999999999"))).toBe(false);
    expect(await verifyPassword(password, stored + "$extra")).toBe(false);
    expect(await verifyPassword(password, "broken")).toBe(false);
    await expect(hashPassword("short")).rejects.toThrow();
  }, 15000);
});
