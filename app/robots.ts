import type { MetadataRoute } from "next";
import { baseUrl } from "@/lib/orders";

/**
 * Only the landing, signup and sign-in pages are useful to a crawler. Merchant
 * dashboards, checkout links, API endpoints and token pages stay out.
 */
export default function robots(): MetadataRoute.Robots {
  const base = baseUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/register", "/login"],
        disallow: ["/dashboard", "/dashboard/", "/api/", "/pay/", "/verify-email", "/reset", "/forgot"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
