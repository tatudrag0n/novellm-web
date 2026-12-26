import type { NextConfig } from "next";

// CSP は強制（enforcing）だが、カスタムプロバイダ機能（ブラウザから任意の
// OpenAI 互換エンドポイントへ直接接続。Tailscale 内の http を含む）を壊さないため
// connect-src は https:/http:/ws:/wss: を開けている。img-src/media-src も
// 外部画像・生成画像の表示のため同様に開けている。
// script-src の 'unsafe-inline' は Next.js のインラインスクリプトと
// テーマ初期化スクリプトのため（nonce 化は middleware 導入が前提で別途）。
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' data: blob: https: http:",
  "connect-src 'self' https: http: ws: wss:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https:",
].join("; ");

// パスキー（WebAuthn）は publickey-credentials-* を self に明示許可する。
const permissionsPolicy = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "midi=()",
  "payment=(self)",
  "publickey-credentials-get=(self)",
  "publickey-credentials-create=(self)",
].join(", ");

const nextConfig: NextConfig = {
  // Cloudflare Workers では next/image の最適化（sharp）が動かず /_next/image が 500 を返す
  images: { unoptimized: true },
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Permissions-Policy", value: permissionsPolicy },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
