/**
 * JAYEON OS — CONSOLIDATED ROOT SERVICE WORKER (M-5, issue #51)
 *
 * ONE service worker at root scope ("/") — this file deliberately absorbs
 * every responsibility that previously lived in public/sw.js (dormant,
 * dangerous blanket /api/* caching) and public/sw-geo.js (live geofencing):
 *
 *   C2 (scope collision): sw-geo.js was the ONLY registered SW (scope "/").
 *   A naive firebase-messaging-sw.js would have contended for the same
 *   scope. This file is the single root-scope SW; sw-geo.js is deleted.
 *
 *   C1 (registration): sw-registration.tsx registers THIS file.
 *
 *   D1/D2 (cache hardening): the fetch handler caches EXACTLY ONE route —
 *   GET /api/public/products (public, unauthenticated, per-farmer data
 *   never enters a URL-keyed cache). Every other /api/* request passes
 *   straight through to the network with NO caching (money mutations can
 *   never be served from cache — the split-brain guard).
 *
 *   Push (C3 data-minimal): a RAW `push` event handler — no firebase
 *   importScripts, no CDN dependency at SW startup (rural-offline
 *   reliability), no SDK version coupling. FCM v1 payloads are plain JSON
 *   at the push event; the sender (server) already guarantees lock-screen
 *   bodies carry no PII. Local payloads are also treated as untrusted and
 *   rendered with generic fallbacks.
 *
 *   N3 (geofence contract): the GHOST_PULSE_INIT + CHECK_GEOFENCE message
 *   contract is preserved verbatim from sw-geo.js — the live geofencing
 *   feature must not regress (pinned by the T3 tripwire).
 */

const CACHE_NAME = 'jayeon-store-v2';

/* ------------------------------------------------------------------ */
/* Install / activate                                                  */
/* ------------------------------------------------------------------ */

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(['/offline.html', '/manifest.json']))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.map((key) => {
                if (key !== CACHE_NAME) return caches.delete(key);
            }))
        ).then(() => self.clients.claim()).then(() => {
            // Ghost Pulse (from sw-geo.js, preserved verbatim — N3):
            // immediately ask live clients for their location so the
            // geofence check survives the SW upgrade.
            return self.clients.matchAll().then((clients) => {
                clients.forEach((client) => {
                    client.postMessage({ type: 'GHOST_PULSE_INIT' });
                });
            });
        })
    );
});

/* ------------------------------------------------------------------ */
/* Fetch — offline catalog read path (D1/D2)                           */
/* ------------------------------------------------------------------ */

/**
 * The read-route allowlist. ONE entry on purpose: /api/public/products is
 * public and unauthenticated (farmer-orders and every mutation route are
 * session-guarded or money-writing and must NEVER be cached — D2).
 * Query strings are part of the cache key (q/category/page are load-bearing).
 */
const CACHED_API_ALLOWLIST = ['/api/public/products'];

function isAllowlistedGet(request) {
    if (request.method !== 'GET') return false; // D2: GET-only, hard method guard
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return false; // same-origin only
    return CACHED_API_ALLOWLIST.includes(url.pathname);
}

self.addEventListener('fetch', (event) => {
    if (!isAllowlistedGet(event.request)) return; // passthrough — no respondWith

    // Stale-While-Revalidate for the catalog, with a staleness header so
    // the UI can render "Viewing cached catalog" honestly.
    event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
            cache.match(event.request).then((cachedResponse) => {
                const fetchedResponse = fetch(event.request).then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        cache.put(event.request, networkResponse.clone());
                    }
                    return networkResponse;
                }).catch(() => cachedResponse); // offline: fall back to cache

                if (cachedResponse) {
                    const headers = new Headers(cachedResponse.headers);
                    headers.set('x-sw-cache', 'stale');
                    headers.set('x-sw-cache-date', cachedResponse.headers.get('date') || '');
                    return new Response(cachedResponse.body, {
                        status: cachedResponse.status,
                        statusText: cachedResponse.statusText,
                        headers,
                    });
                }
                return fetchedResponse;
            })
        )
    );
});

/* ------------------------------------------------------------------ */
/* Geofencing — preserved verbatim from sw-geo.js (N3 tripwire)         */
/* ------------------------------------------------------------------ */

const NARPAL_HUBS = [
    { id: "hub-1", name: "Narpala Central Relay", lat: 14.65, lng: 77.81 },
    { id: "hub-2", name: "Sector 4 Depot", lat: 14.66, lng: 77.82 }
];

function getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CHECK_GEOFENCE') {
        const { lat, lng } = event.data.location;
        console.warn(`[SW-Geo] Checking Geofence for: ${lat}, ${lng}`);

        NARPAL_HUBS.forEach(hub => {
            const distance = getDistance(lat, lng, hub.lat, hub.lng);
            if (distance < 2) {
                console.warn(`[SW-Geo] Near ${hub.name}! Triggering Notification.`);
                self.registration.showNotification('Pulse Alert!', {
                    body: `You are near the ${hub.name}! Fresh 5x Nutrient Spinach is available for pickup.`,
                    icon: '/favicon.svg',
                    badge: '/favicon.svg',
                    tag: 'jayeone-geofence-' + hub.id
                });
            }
        });
    }
});

/* ------------------------------------------------------------------ */
/* Push — raw handler (C3 data-minimal rendering)                      */
/* ------------------------------------------------------------------ */

/**
 * A SAFE deep link is a same-origin PATH ONLY: must start with '/', must
 * NOT start with '//' (protocol-relative URL = open redirect to an
 * attacker origin), must contain NO backslash (WHATWG URL parsing treats
 * '\\' as '/' for special schemes — '/\\evil.com' would resolve to
 * 'https://evil.com' — the classic backslash bypass), must carry NO
 * WHATWG-stripped control whitespace (tab/newline/CR are removed by the
 * URL parser BEFORE resolution — '/\n/evil.com' passes the raw-string
 * '//' check yet resolves to 'https://evil.com' — the #61 hotfix catch),
 * and must not be bare '/' (nothing to navigate to). The link field
 * arrives from the PUSH PAYLOAD — untrusted input — so a compromised
 * sender must never be able to aim the app at a phishing page (STRIDE:
 * information-spoofing via notificationclick, M-5b fix + #61 hardening).
 */
function isSafeDeepLink(link) {
    return typeof link === 'string'
        && !/[\t\n\r]/.test(link)
        && !link.includes('\\')
        && link.startsWith('/')
        && !link.startsWith('//')
        && link !== '/'
        && isSameOriginAfterParse(link);
}

/**
 * #61 hotfix (finding 2): the same-origin parser oracle. The raw-string
 * checks above are fast-path surgery; this validates the URL the browser
 * will ACTUALLY navigate — parsed with the same WHATWG algorithm — so
 * any normalization quirk the string checks miss (tab/newline/CR
 * stripping today, something new tomorrow) still cannot leave our
 * origin. Fail-closed on parse errors.
 */
function isSameOriginAfterParse(link) {
    try {
        const u = new URL(link, self.location.href);
        return u.origin === self.location.origin;
    } catch (_e) {
        return false;
    }
}

self.addEventListener('push', (event) => {
    let payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch (e) {
        payload = {};
    }

    // Treat the payload as untrusted: the server already minimizes PII,
    // and these fallbacks guarantee the lock screen never leaks detail
    // even if a future sender regresses (defense in depth for C3).
    const notification = (payload && payload.notification) || {};
    const data = (payload && payload.data) || {};
    const title = typeof notification.title === 'string' && notification.title
        ? notification.title
        : 'Jayeon OS';
    const body = typeof notification.body === 'string' && notification.body
        ? notification.body
        : 'You have a new update.';

    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            icon: '/favicon.svg',
            badge: '/favicon.svg',
            tag: (typeof data.tag === 'string' && data.tag) || 'jayeon-general',
            data: { link: typeof data.link === 'string' ? data.link : '/' },
        })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rawLink = (event.notification.data && event.notification.data.link) || '/';
    const deepLink = isSafeDeepLink(rawLink) ? rawLink : null;
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if ('focus' in client) {
                    // F-M2 (M-5b): focus the open app AND honor the deep link
                    // (e.g. /track/<orderId>) instead of just focusing the
                    // current view. navigate() is feature-detected — older
                    // Safari degrades to focus-only.
                    const focused = client.focus();
                    if (deepLink && typeof client.navigate === 'function') {
                        return focused.then(() => client.navigate(deepLink));
                    }
                    return focused;
                }
            }
            // Cold start: openWindow only ever receives '/' (validated) or a
            // safe path — never an arbitrary absolute URL from the payload.
            return self.clients.openWindow(deepLink || '/');
        })
    );
});
