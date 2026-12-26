import { describe, expect, it } from "vitest";
import {
  isLocalHostname,
  isPrivateHostname,
  isPrivateOrLocalBaseUrl,
} from "./host";

describe("isLocalHostname", () => {
  it("localhost 系を判定する", () => {
    expect(isLocalHostname("localhost")).toBe(true);
    expect(isLocalHostname("127.0.0.1")).toBe(true);
    expect(isLocalHostname("::1")).toBe(true);
    expect(isLocalHostname("api.openai.com")).toBe(false);
  });
});

describe("isPrivateHostname", () => {
  it("LAN / Tailscale のアドレスを判定する", () => {
    expect(isPrivateHostname("192.168.1.10")).toBe(true);
    expect(isPrivateHostname("10.0.0.5")).toBe(true);
    expect(isPrivateHostname("172.16.0.1")).toBe(true);
    expect(isPrivateHostname("172.31.255.1")).toBe(true);
    // Tailscale の CGNAT 帯
    expect(isPrivateHostname("100.90.243.29")).toBe(true);
    expect(isPrivateHostname("my-pc.tail1234.ts.net")).toBe(true);
    expect(isPrivateHostname("nas.local")).toBe(true);
  });

  it("公開アドレスはプライベートにしない", () => {
    expect(isPrivateHostname("api.openai.com")).toBe(false);
    expect(isPrivateHostname("8.8.8.8")).toBe(false);
    expect(isPrivateHostname("172.32.0.1")).toBe(false);
    expect(isPrivateHostname("100.128.0.1")).toBe(false);
  });
});

describe("isPrivateOrLocalBaseUrl", () => {
  it("base URL から判定する", () => {
    expect(isPrivateOrLocalBaseUrl("http://100.90.243.29:8787/v1")).toBe(true);
    expect(isPrivateOrLocalBaseUrl("http://127.0.0.1:11434/v1")).toBe(true);
    expect(isPrivateOrLocalBaseUrl("https://api.mistral.ai/v1")).toBe(false);
    expect(isPrivateOrLocalBaseUrl("not a url")).toBe(false);
  });
});
