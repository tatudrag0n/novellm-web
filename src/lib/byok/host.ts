/**
 * base URL のホスト分類。
 * ローカル / プライベートネットワーク（LAN・Tailscale 等）の
 * エンドポイントはサーバーから到達できないため、ブラウザから
 * 直接呼び出す対象として扱う。カスタムプロバイダーで自前
 * ルーターやローカル LLM を登録できるようにするための判定。
 */

function ipv4Octets(hostname: string): number[] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (octets.some((o) => Number.isNaN(o) || o > 255)) return null;
  return octets;
}

/** localhost / 127.0.0.0/8 / ::1 等、この端末自身を指すホストか */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "::1") return true;
  const octets = ipv4Octets(host);
  return octets !== null && octets[0] === 127;
}

/** LAN / Tailscale（CGNAT）/ mDNS 等、プライベートネットワークのホストか */
export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isLocalHostname(host)) return true;
  // mDNS / Tailscale MagicDNS / 社内ドメイン
  if (host.endsWith(".local") || host.endsWith(".ts.net") || host.endsWith(".internal")) {
    return true;
  }
  // IPv6 ユニークローカル fc00::/7、リンクローカル fe80::/10
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) return true;
  const octets = ipv4Octets(host);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (Tailscale)
  if (a === 169 && b === 254) return true; // リンクローカル
  return false;
}

/** base URL がローカル / プライベートネットワークを指すか */
export function isPrivateOrLocalBaseUrl(raw: string): boolean {
  try {
    return isPrivateHostname(new URL(raw).hostname);
  } catch {
    return false;
  }
}
