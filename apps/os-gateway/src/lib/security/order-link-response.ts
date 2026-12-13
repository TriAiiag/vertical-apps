import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const ORDER_LINK_RECOVERY = 'లింక్ అందుబాటులో లేదు. / This order link is unavailable.';
export const ORDER_LINK_HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

export function orderLinkRecovery() {
    return new NextResponse(
        '<!doctype html><html lang="te"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Order link recovery</title>' +
        '<main><h1>' + ORDER_LINK_RECOVERY + '</h1>' +
        '<p>మీకు వచ్చిన అసలు ఆర్డర్ నిర్ధారణ లింక్‌ను తెరవండి. / Open the original order confirmation link.</p>' +
        '<p>OTP ద్వారా గెస్ట్ లింక్ పునరుద్ధరణ ఇంకా అందుబాటులో లేదు. / Guest OTP recovery is unavailable.</p>' +
        '<a href="/login?redirectTo=/account">OTPతో మీ ఖాతాలోకి ప్రవేశించండి / Sign in to your account with OTP</a> · ' +
        '<a href="mailto:hello@triaiiag.com">సహాయం / Contact support</a></main></html>',
        { headers: { ...ORDER_LINK_HEADERS, 'Content-Type': 'text/html; charset=utf-8' }, status: 404 },
    );
}

// A fragment keeps the proof out of request URLs, referrers and page analytics.
// The isolated page runs no app scripts and submits the proof in a POST body.
const landingScript = `const proof = new URLSearchParams(location.hash.slice(1)).get('proof');
history.replaceState(null, '', location.pathname);
if (proof) {
    document.getElementById('proof').value = proof;
    document.getElementById('order-link').requestSubmit();
}`;
const scriptHash = createHash('sha256').update(landingScript).digest('base64');

export function orderLinkLanding() {
    return new NextResponse(
        '<!doctype html><html lang="te"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Open order link</title>' +
        '<main><h1>ఆర్డర్ లింక్ / Order link</h1>' +
        '<form method="post" id="order-link"><input id="proof" name="proof" type="hidden"></form>' +
        '<a href="/login?redirectTo=/account">OTPతో మీ ఖాతాలోకి ప్రవేశించండి / Sign in to your account with OTP</a>' +
        '<noscript><p>లింక్ తెరవడానికి JavaScript ప్రారంభించండి. / Enable JavaScript to open your order link.</p></noscript></main>' +
        '<script>' + landingScript + '</script></html>',
        { headers: {
            ...ORDER_LINK_HEADERS,
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${scriptHash}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
        } },
    );
}

export async function postedOrderProof(request: NextRequest) {
    if (request.headers.get('origin') !== request.nextUrl.origin ||
        !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return null;
    const body = await request.text();
    return body.length <= 300 ? new URLSearchParams(body).get('proof') : null;
}
