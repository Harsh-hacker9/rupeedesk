import type { MetadataRoute } from "next";
import { baseUrl } from "@/lib/orders";

/**
 * Public pages only. Dashboard, checkout and API routes need a session, an
 * order id or a key, so they are deliberately left out.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = baseUrl();
  const now = new Date();

  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/register`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/login`, lastModified: now, changeFrequency: "yearly", priority: 0.5 },
  ];
}
