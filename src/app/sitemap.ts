import type { MetadataRoute } from "next";
import { listPublicWorks } from "@/lib/works/publishing";

const BASE = "https://novellm.mct-official.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/explore`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/pricing`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/help`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/contact`, lastModified: now, changeFrequency: "yearly", priority: 0.5 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/legal`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
  // 公開作品のページも検索エンジンに渡す(取得に失敗しても静的エントリは返す)
  try {
    const works = await listPublicWorks({ limit: 300 });
    for (const work of works) {
      if (!work.slug) continue;
      entries.push({
        url: `${BASE}/read/${work.slug}`,
        lastModified: work.updatedAt ? new Date(work.updatedAt) : now,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  } catch {
    // sitemap の生成失敗で静的ページまで巻き込まない
  }
  return entries;
}
