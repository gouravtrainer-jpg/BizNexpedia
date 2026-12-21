import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://biznexpedia.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/explore", "/categories/", "/profiles/", "/about"],
        disallow: ["/admin", "/dashboard", "/api", "/auth"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
