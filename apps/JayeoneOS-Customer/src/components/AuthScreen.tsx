import { useState } from 'react';
import { Smartphone, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL;
if (!GATEWAY_URL && import.meta.env.PROD)
    throw new Error('VITE_GATEWAY_URL must be set in production');
const GATEWAY = GATEWAY_URL || 'http://localhost:3000';

interface AuthScreenProps {
    onLoginSuccess: (customerId: string, accessToken: string) => void;
}

export function AuthScreen({ onLoginSuccess }: AuthScreenProps) {
    const [phone, setPhone] = useState('');
    const [otp, setOtp] = useState('');
    const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSendOtp = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`${GATEWAY}/api/auth/otp/send`, {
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
        } catch {
            setError('Network error. Check connection.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`${GATEWAY}/api/auth/otp/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, token: otp })
            });
            const data = await res.json();
            
            if (res.ok && data.session) {
                // For customer app, we can just use the user ID from the session or data
                onLoginSuccess(data.user_id || data.session.user.id, data.session.access_token);
            } else {
                setError(data.error || 'Invalid OTP.');
            }
        } catch {
            setError('Network error. Check connection.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6 font-sans">
            <div className="w-full max-w-sm flex flex-col items-center">
                <div className="w-20 h-20 bg-emerald-100 rounded-3xl flex items-center justify-center mb-8 border border-emerald-200">
                    <ShieldCheck className="text-emerald-600 w-10 h-10" />
                </div>
                
                <h1 className="text-3xl font-black tracking-tight mb-2 text-stone-900">Jayeone Sovereign</h1>
                <p className="text-stone-500 text-sm mb-12 text-center">Secure authentication required for checkout and order history.</p>

                {error && (
                    <div className="w-full bg-red-50 border border-red-200 text-red-600 text-sm p-4 rounded-xl mb-6 text-center">
                        {error}
                    </div>
                )}

                {step === 'PHONE' ? (
                    <div className="w-full flex flex-col gap-4">
                        <div className="relative">
                            <Smartphone className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                            <input
                                type="tel"
                                placeholder="+91 99999 99999"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className="w-full bg-white border border-stone-200 rounded-2xl py-4 pl-12 pr-4 text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-50 transition-all"
                            />
                        </div>
                        <button
                            onClick={handleSendOtp}
                            disabled={loading || phone.length < 10}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-lg py-4 rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-xl shadow-emerald-900/20"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Get Secure PIN'}
                            {!loading && <ArrowRight className="w-5 h-5" />}
                        </button>
                    </div>
                ) : (
                    <div className="w-full flex flex-col gap-4">
                        <input
                            type="text"
                            placeholder="6-digit PIN"
                            maxLength={6}
                            value={otp}
                            onChange={(e) => setOtp(e.target.value)}
                            className="w-full bg-white border border-stone-200 rounded-2xl py-4 px-4 text-center text-2xl tracking-[1em] text-stone-900 focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-50 transition-all"
                        />
                        <button
                            onClick={handleVerifyOtp}
                            disabled={loading || otp.length < 6}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-lg py-4 rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-xl shadow-emerald-900/20"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Verify Identity'}
                        </button>
                        <button 
                            onClick={() => setStep('PHONE')}
                            className="text-stone-400 text-xs font-bold uppercase tracking-widest mt-4 hover:text-stone-900 transition-colors"
                        >
                            Change Number
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
