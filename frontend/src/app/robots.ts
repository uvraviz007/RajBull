import type { MetadataRoute } from "next";

/**
 * Prevents search engine indexing on development, preview, and staging deployments.
 * Production indexing is enabled only when NODE_ENV === "production",
 * NEXT_PUBLIC_ENABLE_INDEXING === "true", and NEXT_PUBLIC_SITE_URL is configured.
 */
export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const isIndexingEnabled =
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_ENABLE_INDEXING === "true" &&
    Boolean(siteUrl);

  if (!isIndexingEnabled || !siteUrl) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/checkout",
        "/orders",
        "/login",
        "/register",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
        "/dashboard",
        "/admin",
      ],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
