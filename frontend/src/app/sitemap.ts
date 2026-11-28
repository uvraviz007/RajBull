import type { MetadataRoute } from "next";

const PUBLIC_INDEXABLE_ROUTES = [
  "",
  "/linux-vps",
  "/windows-vps",
  "/pricing",
  "/about",
  "/contact",
];

/**
 * Generates sitemap entries only once NEXT_PUBLIC_SITE_URL is configured
 * for a purchased production domain, avoiding invented canonical URLs.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (!siteUrl) {
    return [];
  }

  return PUBLIC_INDEXABLE_ROUTES.map((route) => ({
    url: `${siteUrl}${route}`,
    changeFrequency: route === "" || route === "/pricing" ? "weekly" : "monthly",
    priority: route === "" ? 1 : 0.8,
  }));
}
