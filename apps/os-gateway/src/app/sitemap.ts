import type { MetadataRoute } from 'next';

/**
 * sitemap.ts — Truth Pass SEO batch (issue #103).
 *
 * /sitemap.xml previously 404'd on both the production and preview domains
 * while robots.txt pointed crawlers at it. This generates a real sitemap
 * from the static public surfaces plus the active product and journal
 * routes. Product URLs are included only when the catalog query succeeds —
 * a failing DB never fabricates entries.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://vertical-apps.vercel.app';
    const now = new Date();

    const staticEntries: MetadataRoute.Sitemap = [
        { url: `${site}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
        { url: `${site}/store`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
        { url: `${site}/journal`, lastModified: now, changeFrequency: 'weekly', priority: 0.5 },
        { url: `${site}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
        { url: `${site}/track`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    ];

    try {
        const { getSupabaseServerAdmin } = await import('@/lib/supabase');
        const supabase = getSupabaseServerAdmin();
        const { data: products } = await supabase
            .from('products')
            .select('id, updated_at')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(500);

        const productEntries: MetadataRoute.Sitemap = (products ?? []).map((p: { id: string; updated_at: string | null }) => ({
            url: `${site}/store/${p.id}`,
            lastModified: p.updated_at ? new Date(p.updated_at) : now,
            changeFrequency: 'weekly',
            priority: 0.7,
        }));

        return [...staticEntries, ...productEntries];
    } catch (err) {
        console.error('[sitemap] product query failed — serving static entries only:', err);
        return staticEntries;
    }
}
