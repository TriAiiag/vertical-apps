import type { MetadataRoute } from 'next';

/**
 * robots.ts — Truth Pass SEO batch (issue #103).
 *
 * The old static public/robots.txt pointed its Sitemap directive at a dead
 * domain (jayeoneos-gateway.vercel.app — the project's old Vercel alias,
 * 404 today). This dynamic version always references the live site URL.
 */
export default function robots(): MetadataRoute.Robots {
    const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://vertical-apps.vercel.app';
    return {
        rules: [
            {
                userAgent: '*',
                allow: ['/', '/store', '/journal'],
                disallow: ['/admin', '/api', '/auth'],
            },
        ],
        sitemap: `${site}/sitemap.xml`,
    };
}
