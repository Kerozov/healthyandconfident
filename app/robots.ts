import type { MetadataRoute } from "next";
import { publicSiteOrigin } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const origin = publicSiteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api", "/.well-known"],
    },
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
