import type { MetadataRoute } from "next";
import { listPublicWorks } from "@/lib/works/publishing";

const BASE = "https://novellm.mct-official.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 静的ページの lastmod は付けない。生成時刻を入れると全ページが常に
  // 「今更新された」ことになり、実態と違う lastmod は検索エンジンに
  // 無視される（かえって信用を落とす）。公開作品だけ実更新日時を出す。
  const entries: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/explore`, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/pricing`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/help`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/contact`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${BASE}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/legal`, changeFrequency: "yearly", priority: 0.3 },
  ];
  // 公開作品のページも検索エンジンに渡す(取得に失敗しても静的エントリは返す)
  try {
    const works = await listPublicWorks({ limit: 300 });
    for (const work of works) {
      if (!work.slug) continue;
      entries.push({
        url: `${BASE}/read/${work.slug}`,
        ...(work.updatedAt ? { lastModified: new Date(work.updatedAt) } : {}),
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  } catch {
    // sitemap の生成失敗で静的ページまで巻き込まない
  }
  return entries;
}
