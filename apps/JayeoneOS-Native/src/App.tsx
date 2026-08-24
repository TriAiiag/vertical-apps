import { useState, useEffect } from 'react';
import { Camera, Video, Wifi, WifiOff, LogOut } from 'lucide-react';
import LiveCameraFeed from './LiveCameraFeed';
import { GoLiveScreen } from './components/screens/GoLiveScreen';
import { AuthScreen } from './components/AuthScreen';
import { useNetworkSync } from './hooks/useNetworkSync';

type Tab = 'scan' | 'golive';

function isTokenValid(token: string | null): boolean {
    if (!token) return false;
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return false;
        const payload = JSON.parse(atob(parts[1]));
        if (!payload.exp) return true;
        return payload.exp * 1000 > Date.now();
    } catch {
        return false;
    }
}

function App() {
    const [farmerId, setFarmerId] = useState<string | null>(() => {
        const storedToken = localStorage.getItem('jayeone_access_token');
        const storedId = localStorage.getItem('jayeone_farmer_id');
        if (storedId && isTokenValid(storedToken)) {
            return storedId;
        }
        return null;
    });
    const [accessToken, setAccessToken] = useState<string | null>(() => {
        const storedToken = localStorage.getItem('jayeone_access_token');
        return isTokenValid(storedToken) ? storedToken : null;
    });

    const [activeTab, setActiveTab] = useState<Tab>('scan');
    const [isOnline, setIsOnline] = useState(navigator.onLine);

    // Sync vault when network reconnects
    useNetworkSync();

    const handleLoginSuccess = (id: string, token: string) => {
        localStorage.setItem('jayeone_farmer_id', id);
        localStorage.setItem('jayeone_access_token', token);
        setFarmerId(id);
        setAccessToken(token);
    };

    const handleLogout = () => {
        localStorage.removeItem('jayeone_farmer_id');
        localStorage.removeItem('jayeone_access_token');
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
                        <h1 className="text-ink font-bold text-base leading-tight">జయోన్ ఫామ్</h1>
                        <p className="text-ink-muted text-[10px] leading-tight">Jayeone Farms</p>
                    </div>
                </div>
                {/* Online/Offline indicator */}
                <div className={`badge ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {isOnline ? <Wifi size={12} className="mr-1" /> : <WifiOff size={12} className="mr-1" />}
                    {isOnline ? 'ఆన్‌లైన్' : 'ఆఫ్‌లైన్'}
                </div>
            </header>

            {/* Tab Content */}
            <main className="pb-20 min-h-[calc(100vh-60px)]">
                {activeTab === 'scan' && <LiveCameraFeed />}
                {activeTab === 'golive' && <GoLiveScreen />}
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
                        {activeTab === 'scan' ? 'స్కాన్' : 'స్కాన్'}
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
                        {activeTab === 'golive' ? 'లైవ్' : 'లైవ్'}
                    </span>
                    <span className="text-[9px] text-ink-muted">Go Live</span>
                </button>
            </nav>
        </div>
    );
}

export default App;
