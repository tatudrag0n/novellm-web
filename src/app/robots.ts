import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/works/", "/settings/"],
      },
    ],
    sitemap: "https://novellm.mct-official.com/sitemap.xml",
  };
}
