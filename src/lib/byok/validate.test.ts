import { describe, expect, it } from "vitest";
import { isAllowedBaseUrl, validateProviderInput } from "./validate";

describe("isAllowedBaseUrl", () => {
  it("https は許可する", () => {
    expect(isAllowedBaseUrl("https://api.openai.com/v1")).toBe(true);
    expect(isAllowedBaseUrl("https://opencode.ai/zen/go/v1")).toBe(true);
  });

  it("localhost / 127.0.0.1 の http は許可する", () => {
    expect(isAllowedBaseUrl("http://localhost:1234/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://127.0.0.1:11434/v1")).toBe(true);
  });

  it("外部ホストの http は拒否する", () => {
    expect(isAllowedBaseUrl("http://api.example.com/v1")).toBe(false);
  });

  it("LAN / Tailscale 等プライベートネットワークの http は許可する", () => {
    expect(isAllowedBaseUrl("http://192.168.1.10:8787/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://100.90.243.29:8787/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://my-pc.tail1234.ts.net:8787/v1")).toBe(true);
  });

  it("不正な URL は拒否する", () => {
    expect(isAllowedBaseUrl("not a url")).toBe(false);
    expect(isAllowedBaseUrl("ftp://example.com")).toBe(false);
  });
});

describe("validateProviderInput", () => {
  const valid = {
    provider: "opencode-go",
    label: "OpenCode Go",
    baseUrl: "https://opencode.ai/zen/go/v1",
    model: "deepseek-v4.1-flash",
    protocol: "openai_chat",
    apiKey: "sk-test",
  };

  it("正しい入力を通す", () => {
    const result = validateProviderInput(valid);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.protocol).toBe("openai_chat");
    }
  });

  it("モデルが空なら拒否する", () => {
    const result = validateProviderInput({ ...valid, model: "" });
    expect(result.ok).toBe(false);
  });

  it("http の外部 URL を拒否する", () => {
    const result = validateProviderInput({ ...valid, baseUrl: "http://api.example.com/v1" });
    expect(result.ok).toBe(false);
  });

  it("不正なプロトコルを拒否する", () => {
    const result = validateProviderInput({ ...valid, protocol: "grpc" });
    expect(result.ok).toBe(false);
  });
});
