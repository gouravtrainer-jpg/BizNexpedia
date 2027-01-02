import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/explore",
          "/articles",
          "/articles/",
          "/services",
          "/pricing",
          "/categories/",
          "/profiles/",
          "/about",
          "/contact",
          "/privacy",
          "/terms",
          "/refund-policy",
          "/cancellation-policy",
          "/disclaimer",
        ],
        disallow: ["/admin", "/dashboard", "/api", "/auth"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
