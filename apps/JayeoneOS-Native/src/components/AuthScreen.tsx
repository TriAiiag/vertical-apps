import { useState } from 'react';
import { Smartphone, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';
import { fetchWithRetry } from '../lib/fetchWithRetry';

interface AuthScreenProps {
    onLoginSuccess: (farmerId: string, accessToken: string) => void;
}

export function AuthScreen({ onLoginSuccess }: AuthScreenProps) {
    const [phone, setPhone] = useState('');
    const [otp, setOtp] = useState('');
    const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const GATEWAY = import.meta.env.VITE_GATEWAY_URL || 'http://localhost:3000';

    const handleSendOtp = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetchWithRetry(`${GATEWAY}/api/auth/otp/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone })
            });
            const data = await res.json();
            
            if (res.ok) {
                setStep('OTP');
            } else {
                setError(data.error || 'Failed to send OTP.');
            }
        } catch (e) {
            setError('Network error. Check connection.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetchWithRetry(`${GATEWAY}/api/auth/otp/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, token: otp })
            });
            const data = await res.json();
            
            if (res.ok && data.session) {
                // Return success up to App component
                onLoginSuccess(data.farmer_id, data.session.access_token);
            } else {
                setError(data.error || 'Invalid OTP.');
            }
        } catch (e) {
            setError('Network error. Check connection.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 text-white font-sans">
            <div className="w-full max-w-sm flex flex-col items-center">
                <div className="w-20 h-20 bg-green-500/20 rounded-3xl flex items-center justify-center mb-8 border border-green-500/30">
                    <ShieldCheck className="text-green-500 w-10 h-10" />
                </div>
                
                <h1 className="text-3xl font-black tracking-tight mb-2">Jayeone OS</h1>
                <p className="text-white/50 text-sm mb-12 text-center">Secure authentication required for offline storage and AI arbitration.</p>

                {error && (
                    <div role="alert" className="w-full bg-red-500/10 border border-red-500/20 text-red-400 text-sm p-4 rounded-xl mb-6 text-center">
                        {error}
                    </div>
                )}

                {step === 'PHONE' ? (
                    <div className="w-full flex flex-col gap-4">
                        <div className="relative">
                            <Smartphone className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 w-5 h-5" />
                            <input
                                type="tel"
                                aria-label="Phone Number"
                                autoComplete="tel"
                                placeholder="+91 99999 99999"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-white placeholder-white/30 focus:outline-none focus:border-green-500 transition-colors"
                            />
                        </div>
                        <button
                            onClick={handleSendOtp}
                            disabled={loading || phone.length < 10}
                            aria-label="Get Secure PIN"
                            className="w-full bg-green-500 hover:bg-green-400 text-black font-black text-lg py-4 rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Get Secure PIN'}
                            {!loading && <ArrowRight className="w-5 h-5" />}
                        </button>
                    </div>
                ) : (
                    <div className="w-full flex flex-col gap-4">
                        <input
                            type="text"
                            aria-label="6-digit PIN"
                            autoComplete="one-time-code"
                            placeholder="6-digit PIN"
                            maxLength={6}
                            value={otp}
                            onChange={(e) => setOtp(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-4 text-center text-2xl tracking-[1em] text-white focus:outline-none focus:border-green-500 transition-colors"
                        />
                        <button
                            onClick={handleVerifyOtp}
                            disabled={loading || otp.length < 6}
                            aria-label="Verify Identity"
                            className="w-full bg-green-500 hover:bg-green-400 text-black font-black text-lg py-4 rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Verify Identity'}
                        </button>
                        <button 
                            onClick={() => setStep('PHONE')}
                            aria-label="Change Phone Number"
                            className="text-white/40 text-xs font-bold uppercase tracking-widest mt-4 hover:text-white transition-colors"
                        >
                            Change Number
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
