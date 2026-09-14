"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * SW registration + FCM push registration (M-5, issue #51).
 *
 * C1: registers the CONSOLIDATED root service worker `/sw.js` (previously
 *     `/sw-geo.js`; the geofence contract moved INTO sw.js — C2).
 * N3: the GHOST_PULSE_INIT / CHECK_GEOFENCE listener is preserved verbatim.
 *
 * FCM app-side flow: the Firebase web config (NEXT_PUBLIC_FIREBASE_*) and
 * VAPID key are env-gated — with gate-0 pending everything degrades to
 * SW-only (offline cache still works; no push until the owner sets env).
 * Permission is requested ONLY from a user gesture: this component renders
 * a small "Enable notifications" pill while permission is undetermined,
 * visible after login. Guests never see it (NEW-1 — no guest push).
 */

const FIREBASE_WEB_CONFIGURED = Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID
);

async function registerForPush(swRegistration: ServiceWorkerRegistration): Promise<boolean> {
    if (!FIREBASE_WEB_CONFIGURED) return false;
    if (typeof Notification === 'undefined') return false;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return false;

    const [{ initializeApp, getApps, getApp }, { getMessaging, getToken }] =
        await Promise.all([
            import('firebase/app'),
            import('firebase/messaging'),
        ]);

    const app = getApps().length
        ? getApp()
        : initializeApp({
            apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
            authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
            projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
            messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
            appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID!,
        });

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
        serviceWorkerRegistration: swRegistration, // C2: same registration, no second SW
    });
    if (!token) return false;

    // Session-bound registration — 401 for guests discards the token
    // silently (NEW-1: guests are WhatsApp-only by design).
    const res = await fetch('/api/notifications/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, platform: 'web' }),
    });
    return res.ok;
}

export function SWRegistration() {
    const [showEnablePill, setShowEnablePill] = useState(false);
    const [busy, setBusy] = useState(false);
    const router = useRouter();

    useEffect(() => {
        let regRef: ServiceWorkerRegistration | null = null;
        let isMounted = true;

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker
                .register('/sw.js')
                .then(async (reg) => {
                    regRef = reg;
                    console.warn('⚡ [Service Worker] Registered:', reg.scope);

                    // Ghost Pulse listener — preserved verbatim from the
                    // sw-geo.js contract (N3 tripwire pins this).
                    navigator.serviceWorker.addEventListener('message', (event) => {
                        if (event.data && event.data.type === 'GHOST_PULSE_INIT') {
                            console.warn('👻 [Ghost Pulse] SW Requested Immediate Location.');
                            if ('geolocation' in navigator) {
                                navigator.geolocation.getCurrentPosition((pos) => {
                                    if (navigator.serviceWorker.controller) {
                                        navigator.serviceWorker.controller.postMessage({
                                            type: 'CHECK_GEOFENCE',
                                            location: { lat: pos.coords.latitude, lng: pos.coords.longitude }
                                        });
                                    }
                                });
                            }
                        }
                        // ⚡ M-5b (issue #51): Soft-navigation message handler.
                        // Instead of sw.js doing a hard client.navigate() which
                        // destroys local React state, it posts NAVIGATE here.
                        if (event.data && event.data.type === 'NAVIGATE' && event.data.url) {
                            router.push(event.data.url);
                        }
                    });

                    // Offer push enrollment only when it can possibly work
                    // AND the user hasn't already decided.
                    if (
                        FIREBASE_WEB_CONFIGURED &&
                        typeof Notification !== 'undefined' &&
                        Notification.permission === 'default'
                    ) {
                        // ⚡ M-5b (F-M1 / A2): Client-side session check.
                        // Non-blocking (no hydration mismatch). Guests NEVER see it.
                        import("@/lib/supabase").then(({ getSupabase }) => {
                            getSupabase().auth.getSession().then(({ data: { session } }) => {
                                if (isMounted && session?.user) {
                                    setShowEnablePill(true);
                                }
                            });
                        }).catch(err => console.error("Failed to load auth:", err));
                    }
                })
                .catch(err => console.error('❌ [Service Worker] Registration failed:', err));
        }

        return () => { 
            regRef = null; 
            isMounted = false;
        };
    }, []);

    const onEnableClick = async () => {
        setBusy(true);
        try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) await registerForPush(reg);
        } catch (err) {
            console.warn('[Push] enrollment failed:', err);
        } finally {
            setBusy(false);
            setShowEnablePill(false);
        }
    };

    if (!showEnablePill) return null;

    return (
        <button
            onClick={onEnableClick}
            disabled={busy}
            className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full border border-emerald-500/30 bg-black/80 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-emerald-400 shadow-lg backdrop-blur transition-all hover:bg-emerald-500/10 disabled:opacity-50"
        >
            {busy ? 'Enabling…' : '🔔 Enable notifications'}
        </button>
    );
}
