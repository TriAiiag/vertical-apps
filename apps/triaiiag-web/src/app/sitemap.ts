import type { MetadataRoute } from "next";

/**
 * Public sitemap — the five public routes. /contact joins only after the
 * owner verifies the contact mailbox (register row B17); /login, /dashboard
 * and /legal/* are noindex and never listed.
 *
 * Absolute URLs require a site origin. The deployable origin is provided via
 * NEXT_PUBLIC_SITE_URL; the fallback is the venture's expected domain, which
 * the owner must still confirm (register row B21) before this app is
 * deployed to it. No canonical tags are emitted until B21 is confirmed.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://triaiiag.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes: Array<{ path: string; priority: number }> = [
    { path: "", priority: 1 },
    { path: "/jayeone-os", priority: 0.8 },
    { path: "/research", priority: 0.7 },
    { path: "/ai-engineering", priority: 0.7 },
    { path: "/about", priority: 0.6 },
  ];

  return routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    changeFrequency: "monthly",
    priority: route.priority,
  }));
}
