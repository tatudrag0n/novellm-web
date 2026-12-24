import type { MetadataRoute } from "next";

const BASE = "https://novellm.mct-official.com";

// エディタ専用化（2026-12-24）: 公開作品ページは廃止し、静的ページのみ。
// 静的ページの lastmod は付けない（生成時刻を入れると全ページが常に
// 「今更新された」ことになり、実態と違う lastmod は信用を落とす）。
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/pricing`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/help`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/contact`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${BASE}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/legal`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
