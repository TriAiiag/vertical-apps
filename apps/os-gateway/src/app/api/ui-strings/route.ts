import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { SUPPORTED_LANGUAGES } from '@jayeone/shared-logic';

/**
 * GET /api/ui-strings?lang=te
 *
 * r133 (#103): the farmer app's i18n remote backend has fetched this route
 * since it was written — but the route never existed (r132-panel-C phantom
 * route), so dynamic translations silently fell back to bundled shell
 * strings forever. The ui_strings table is RLS-public-read by design
 * (20260814000001). Response shape matches the client's fetchTranslations:
 * { translations: { [string_key]: value } } with en fallback per key.
 */
// r134 (#103): the language inventory is a shared-logic constant now
// (apps/shared-logic/src/languages.ts) — one list for the route, the
// native i18n backend and future consumers, instead of a per-file copy.
const SUPPORTED = new Set<string>(SUPPORTED_LANGUAGES);

export async function GET(req: NextRequest) {
    // Panel-E r133: every sibling public route is rate-limited; match them.
    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'ui_strings', 20, 60 * 1000);
    if (isLimited) return NextResponse.json({ translations: {} }, { status: 429 });

    const lang = (req.nextUrl.searchParams.get('lang') || 'te').toLowerCase();
    if (!SUPPORTED.has(lang)) {
        return NextResponse.json({ translations: {} });
    }

    const supabase = getSupabaseServerAdmin();
    const { data, error } = await supabase
        .from('ui_strings')
        .select('string_key, en, te, hi, ta, kn')
        .limit(2000);

    if (error) {
        console.error('[GET /api/ui-strings]', error.message);
        return NextResponse.json({ translations: {} });
    }

    const isPlaceholder = (s?: string | null): boolean => {
        if (!s) return true;
        const trimmed = s.trim();
        return trimmed.startsWith('TODO') || trimmed.includes('TODO-Telugu') || trimmed.includes('TODO:');
    };

    const translations: Record<string, string> = {};
    for (const row of data || []) {
        const langVal = (row as Record<string, string>)[lang];
        const enVal = row.en;

        let resolvedValue: string | null = null;
        if (langVal && !isPlaceholder(langVal)) {
            resolvedValue = langVal;
        } else if (enVal && !isPlaceholder(enVal)) {
            resolvedValue = enVal;
        }

        if (resolvedValue) {
            translations[row.string_key] = resolvedValue;
        }
    }

    return NextResponse.json(
        { translations },
        { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } }
    );
}
