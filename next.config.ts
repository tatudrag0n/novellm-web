import type { NextConfig } from "next";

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
};

export default nextConfig;
