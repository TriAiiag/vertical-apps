// ====================================================================
// 🔐 SECURITY FIX (P0-M2 + P0-A11Y-2): App.tsx — Encrypted Token Storage
//   + dynamic <html lang> — CORRECTED by Phase-6 audit (2026-09-02).
//
// CORRECTIONS vs the submitted bundle:
//   1. Integrated the A11Y-2 dynamic-lang useEffect directly — the bundle
//      shipped M-2 as an App.tsx REPLACEMENT while its A11Y-2 instructions
//      patch the ORIGINAL App.tsx. Applying both as written would conflict.
//      This file is the single integrated replacement.
//   2. This file must be applied TOGETHER with the corrected versions of
//      useArbiterClient.ts / useProduceListing.ts / useAuthenticatedFetch.ts
//      (vault-based token reads) — otherwise wiping localStorage bricks
//      every authenticated feature (scan, produce listing, go-live).
// ====================================================================

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';   // 🔐 A11Y-2
import { Camera, Video, Wifi, WifiOff, LogOut, ClipboardList } from 'lucide-react';
import LiveCameraFeed from './LiveCameraFeed';
import { GoLiveScreen } from './components/screens/GoLiveScreen';
import { OrdersScreen } from './components/screens/OrdersScreen';
import { AuthScreen } from './components/AuthScreen';
import { useNetworkSync } from './hooks/useNetworkSync';
// 🔐 SECURITY FIX (P0-M2): Encrypted storage replaces localStorage
import {
    secureGet,
    secureSet,
    secureRemove,
    migrateLegacyLocalStorage,
    TOKEN_KEY,
    FARMER_ID_KEY,
} from './lib/secure-storage';

// r133 (#103): third tab surfaces the farmer's earnings — the backend
// (/api/farmer/orders) has been live and unconsumed since it was built.
type Tab = 'scan' | 'golive' | 'orders';

function isTokenValid(token: string | null): boolean {
    if (!token) return false;
    // dY"? SECURITY FIX: Only allow bypass token in local development
    if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_BYPASS === 'true' && token === 'BYPASS_TOKEN_123') return true;
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return false;
        // r128 (issue #103): Supabase JWTs encode the payload as base64url,
        // but atob() only accepts standard base64 — every real login token
        // threw here, isTokenValid returned false, and the vault purge in the
        // bootstrap effect logged the farmer out on every cold start (the
        // permanent login-death loop). Convert base64url -> base64, restore
        // the '=' padding atob requires, and decode as UTF-8 so non-ASCII
        // claims (Telugu names in user_metadata) survive the round trip.
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const json = decodeURIComponent(
            atob(padded)
                .split('')
                .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
        );
        const payload = JSON.parse(json);
        if (!payload.exp) return true;
        return payload.exp * 1000 > Date.now();
    } catch {
        return false;
    }
}

function App() {
    // 🔐 SECURITY FIX (P0-M2): Loading state while the async vault resolves.
    // Until the vault is read, render a minimal splash so we never
    // briefly flash the AuthScreen for a logged-in user (or vice versa).
    const [vaultLoading, setVaultLoading] = useState<boolean>(true);
    const [farmerId, setFarmerId] = useState<string | null>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);

    const [activeTab, setActiveTab] = useState<Tab>('scan');
    const [isOnline, setIsOnline] = useState(navigator.onLine);

    // Sync vault when network reconnects
    useNetworkSync();

    // 🔐 SECURITY FIX (P0-A11Y-2): Keep <html lang> in sync with the
    // active i18next language so TalkBack / VoiceOver pick the right
    // pronunciation engine and we satisfy WCAG 3.1.1 (Language of Page).
    // Without this, Telugu text is read aloud with English phoneme rules.
    const { t, i18n } = useTranslation();
    useEffect(() => {
        const lng = i18n.language || 'en-IN';
        const htmlLang = lng.startsWith('te') ? 'te'
                       : lng.startsWith('hi') ? 'hi'
                       : 'en';
        document.documentElement.lang = htmlLang;
    }, [i18n.language]);

    // 🔐 SECURITY FIX (P0-M2): One-time bootstrap of credentials from
    // encrypted storage. Also migrates any legacy localStorage value.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            // Move any pre-existing plaintext credentials into the vault
            // and wipe the localStorage copies. Safe to call every boot.
            await migrateLegacyLocalStorage();

            const token = await secureGet(TOKEN_KEY);
            const id = await secureGet(FARMER_ID_KEY);

            if (cancelled) return;

            if (id && isTokenValid(token)) {
                setFarmerId(id);
                setAccessToken(token);
            } else {
                // Stale or invalid — purge so we don't keep a dead token.
                await secureRemove(TOKEN_KEY);
                await secureRemove(FARMER_ID_KEY);
                setFarmerId(null);
                setAccessToken(null);
            }
            setVaultLoading(false);
        })();
        return () => { cancelled = true; };
    }, []);

    const handleLoginSuccess = async (id: string, token: string) => {
        // 🔐 SECURITY FIX (P0-M2): Persist via encrypted vault (not localStorage)
        await secureSet(FARMER_ID_KEY, id);
        await secureSet(TOKEN_KEY, token);
        setFarmerId(id);
        setAccessToken(token);
    };

    const handleLogout = async () => {
        // 🔐 SECURITY FIX (P0-M2): Wipe from encrypted vault (not localStorage)
        await secureRemove(FARMER_ID_KEY);
        await secureRemove(TOKEN_KEY);
        setFarmerId(null);
        setAccessToken(null);
    };

    // Track online/offline status for UI
    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    // 🔐 SECURITY FIX (P0-M2): While the async vault is resolving, show a
    // minimal splash. We do NOT pre-jump to AuthScreen because a logged-in
    // user would see a one-frame flash of the login form.
    if (vaultLoading) {
        return (
            <div className="phone-shell flex items-center justify-center">
                <div className="w-10 h-10 rounded-lg bg-emerald-500 flex items-center justify-center animate-pulse">
                    <span className="text-white font-bold text-base">J</span>
                </div>
            </div>
        );
    }

    // 🔐 AUTH SCREEN GATE (M-4): If no valid farmer session, render AuthScreen
    if (farmerId === null || !accessToken || !isTokenValid(accessToken)) {
        return <AuthScreen onLoginSuccess={handleLoginSuccess} />;
    }

    return (
        <div className="phone-shell">
            {/* Header */}
            <header className="app-header px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
                        <span className="text-white font-bold text-sm">J</span>
                    </div>
                    <div>
                        <h1 className="text-ink font-bold text-base leading-tight">{t('app.title', 'జయోన్ ఫామ్')}</h1>
                        <p className="text-ink-muted text-[10px] leading-tight">Jayeone Farms</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/* Online/Offline indicator */}
                    <div className={`badge ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {isOnline ? <Wifi size={12} className="mr-1" /> : <WifiOff size={12} className="mr-1" />}
                        {isOnline ? t('common.online', 'ఆన్‌లైన్') : t('common.offline', 'ఆఫ్‌లైన్')}
                    </div>
                    {/* r133 (#103): handleLogout existed since M-2 but no button
                        was ever mounted (dropped from the final r128 branch) —
                        the farmer had no way out of a session. */}
                    <button
                        onClick={handleLogout}
                        className="p-2 rounded-lg text-ink-muted hover:text-red-600 hover:bg-red-50 transition-colors"
                        aria-label="Logout"
                        title="Logout"
                    >
                        <LogOut size={16} />
                    </button>
                </div>
            </header>

            {/* Tab Content */}
            <main className="pb-20 min-h-[calc(100vh-60px)]">
                {activeTab === 'scan' && <LiveCameraFeed />}
                {activeTab === 'golive' && <GoLiveScreen />}
                {activeTab === 'orders' && <OrdersScreen />}
            </main>

            {/* Bottom Navigation — 2 tabs only */}
            <nav className="bottom-nav px-4 py-2 flex justify-around items-center">
                <button
                    onClick={() => setActiveTab('scan')}
                    className={`flex flex-col items-center gap-1 px-6 py-2 rounded-xl transition-all ${
                        activeTab === 'scan'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'text-ink-muted'
                    }`}
                >
                    <Camera size={22} strokeWidth={activeTab === 'scan' ? 2.5 : 2} />
                    <span className="text-[10px] font-semibold">
                        {t('nav.scan', 'స్కాన్')}
                    </span>
                    <span className="text-[9px] text-ink-muted">Scan</span>
                </button>

                <button
                    onClick={() => setActiveTab('golive')}
                    className={`flex flex-col items-center gap-1 px-6 py-2 rounded-xl transition-all ${
                        activeTab === 'golive'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'text-ink-muted'
                    }`}
                >
                    <Video size={22} strokeWidth={activeTab === 'golive' ? 2.5 : 2} />
                    <span className="text-[10px] font-semibold">
                        {t('nav.golive', 'లైవ్')}
                    </span>
                    <span className="text-[9px] text-ink-muted">Go Live</span>
                </button>
                <button
                    onClick={() => setActiveTab('orders')}
                    className={`flex flex-col items-center gap-1 px-6 py-2 rounded-xl transition-all ${
                        activeTab === 'orders'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'text-ink-muted'
                    }`}
                >
                    <ClipboardList size={22} strokeWidth={activeTab === 'orders' ? 2.5 : 2} />
                    <span className="text-[10px] font-semibold">
                        {t('nav.orders', 'ఆర్డర్లు')}
                    </span>
                    <span className="text-[9px] text-ink-muted">Orders</span>
                </button>
            </nav>
        </div>
    );
}

export default App;
