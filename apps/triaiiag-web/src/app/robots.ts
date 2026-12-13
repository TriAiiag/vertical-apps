import type { MetadataRoute } from "next";

/**
 * Robots policy.
 * - /auth is disallowed outright (OAuth plumbing).
 * - /login, /dashboard, /legal/* stay crawlable at the robots level and rely on
 *   page-level noindex metadata so crawlers can actually READ the noindex
 *   directive (skeptic S11). Those pages carry `robots: { index: false }`.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        disallow: ["/auth"],
      },
    ],
  };
}
