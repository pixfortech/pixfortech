import type { MetadataRoute } from "next";
import { site } from "@/lib/content";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/portal/", "/admin/", "/changelog/", "/login", "/forgot-password", "/reset-password", "/verify-email", "/redirect"],
    }],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
