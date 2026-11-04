"use client"

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Phone, Loader2, ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { signInWithPhone, verifyOtp, signInWithGoogle } from "../../lib/supabase";

type AuthStep = "phone" | "otp" | "done" | "link_phone" | "verify_link_phone";

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-neutral-950" />}>
            <LoginContent />
        </Suspense>
    );
}

function LoginContent() {
    const searchParams = useSearchParams();
    const isMissingPhone = searchParams.get('missing_phone') === 'true';
    const [step, setStep] = useState<AuthStep>(isMissingPhone ? "link_phone" : "phone");
    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");
    const redirectTo = searchParams.get('next') || searchParams.get('redirectTo') || "/account";

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        const fullPhone = phone.startsWith("+91") ? phone : `+91${phone.replace(/^0+/, '')}`;

        if (fullPhone.length < 13) {
            setError("Please enter a valid 10-digit phone number");
            return;
        }

        setIsLoading(true);
        try {
            const { error } = await signInWithPhone(fullPhone);
            if (error) {
                if (error.message.includes("fetch") || error.message.includes("network")) {
                    setError("Phone login is being set up. Please use Google Sign-In below for now.");
                } else {
                    setError(error.message);
                }
            } else {
                setStep("otp");
            }
        } catch {
            setError("Phone login is being set up. Please use Google Sign-In below for now.");
        }
        setIsLoading(false);
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (otp.length < 6) {
            setError("Please enter the 6-digit code");
            return;
        }

        const fullPhone = phone.startsWith("+91") ? phone : `+91${phone.replace(/^0+/, '')}`;

        setIsLoading(true);
        const { error } = await verifyOtp(fullPhone, otp);
        setIsLoading(false);

        if (error) {
            setError(error.message);
        } else {
            setStep("done");
            // Redirect to account page after short delay
            setTimeout(() => {
                window.location.href = redirectTo;
            }, 1500);
        }
    };

    const handleGoogleLogin = async () => {
        setError("");
        try {
            const { error } = await signInWithGoogle(redirectTo);
            if (error) {
                if (error.message.includes("fetch") || error.message.includes("network")) {
                    setError("Google login is being configured. Please try again later.");
                } else {
                    setError(error.message);
                }
            }
        } catch {
            setError("Google login is being configured. Please try again later.");
        }
    };

    const handleLinkPhone = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        const fullPhone = phone.startsWith("+91") ? phone : `+91${phone.replace(/^0+/, '')}`;
        if (fullPhone.length < 13) return setError("Please enter a valid 10-digit phone number");

        setIsLoading(true);
        const { getSupabaseBrowserClient } = await import('../../lib/supabase');
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase.auth.updateUser({ phone: fullPhone });
        setIsLoading(false);

        if (error) {
            setError(error.message);
        } else {
            setStep("verify_link_phone");
        }
    };

    const handleVerifyLinkPhone = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (otp.length < 6) return setError("Please enter the 6-digit code");

        const fullPhone = phone.startsWith("+91") ? phone : `+91${phone.replace(/^0+/, '')}`;
        setIsLoading(true);
        const { getSupabaseBrowserClient } = await import('../../lib/supabase');
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase.auth.verifyOtp({ phone: fullPhone, token: otp, type: 'phone_change' });
        setIsLoading(false);

        if (error) {
            setError(error.message);
        } else {
            setStep("done");
            setTimeout(() => window.location.href = redirectTo, 1500);
        }
    };

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
            {/* Ambient Background */}
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-emerald-500/10 blur-[150px] rounded-full pointer-events-none" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-amber-500/5 blur-[120px] rounded-full pointer-events-none" />

            {/* Back Button */}
            <Link href="/store" className="fixed top-6 left-6 flex items-center gap-2 text-neutral-500 hover:text-white transition-colors group z-20">
                <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                <span className="text-xs font-semibold tracking-widest uppercase">Back to Store</span>
            </Link>

            <div className="w-full max-w-md relative z-10">
                {/* Logo */}
                <div className="text-center mb-10">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold tracking-widest uppercase mb-6">
                        <ShieldCheck size={14} />
                        Secure Login
                    </div>
                    <h1 className="text-4xl font-bold tracking-tight mb-2">Welcome to <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-500">Jayeone</span></h1>
                    <p className="text-neutral-500 text-sm">Login to track orders, save favorites, and earn rewards</p>
                </div>

                {/* Auth Card */}
                <div className="bg-white/[0.03] border border-white/10 backdrop-blur-xl rounded-3xl p-8 shadow-2xl">

                    {/* STEP 1: Phone Number (or Link Phone) */}
                    {(step === "phone" || step === "link_phone") && (
                        <form onSubmit={step === "link_phone" ? handleLinkPhone : handleSendOtp} className="flex flex-col gap-5">
                            {step === "link_phone" && (
                                <div className="mb-4">
                                    <p className="text-emerald-400 font-bold text-lg mb-1">Almost done!</p>
                                    <p className="text-neutral-400 text-sm">Please verify your phone number to link your past Cash-on-Delivery orders to your Google account.</p>
                                </div>
                            )}
                            <div>
                                <label htmlFor="login-phone" className="text-xs font-semibold text-neutral-400 tracking-widest uppercase mb-2 block">
                                    Phone Number
                                </label>
                                <div className="flex items-center gap-2">
                                    <span className="text-neutral-400 font-bold text-lg px-3 py-3 bg-white/[0.05] rounded-xl border border-white/10">+91</span>
                                    <input
                                        id="login-phone"
                                        type="tel"
                                        placeholder="9876543210"
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                        className="flex-1 bg-white/[0.05] border border-white/10 text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all text-lg tracking-wider placeholder:text-neutral-600"
                                        autoFocus
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading || phone.length < 10}
                                className="w-full py-4 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold text-lg hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 shadow-[0_0_30px_-5px_rgba(16,185,129,0.4)]"
                            >
                                {isLoading ? (
                                    <><Loader2 size={20} className="animate-spin" /> Sending Code...</>
                                ) : (
                                    <><Phone size={18} /> Send OTP <ArrowRight size={16} /></>
                                )}
                            </button>
                        </form>
                    )}

                    {/* STEP 2: OTP Verification */}
                    {(step === "otp" || step === "verify_link_phone") && (
                        <form onSubmit={step === "verify_link_phone" ? handleVerifyLinkPhone : handleVerifyOtp} className="flex flex-col gap-5">
                            <div className="text-center mb-2">
                                <p className="text-neutral-400 text-sm">We sent a code to <span className="text-white font-bold">+91 {phone}</span></p>
                                <button type="button" onClick={() => setStep(step === "verify_link_phone" ? "link_phone" : "phone")} className="text-emerald-400 text-xs mt-1 hover:underline">Change number</button>
                            </div>

                            <div>
                                <label htmlFor="login-otp" className="text-xs font-semibold text-neutral-400 tracking-widest uppercase mb-2 block">
                                    Enter 6-Digit Code
                                </label>
                                <input
                                    id="login-otp"
                                    type="text"
                                    placeholder="• • • • • •"
                                    value={otp}
                                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    className="w-full bg-white/[0.05] border border-white/10 text-white rounded-xl py-4 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-center text-2xl tracking-[0.5em] font-bold placeholder:text-neutral-700 placeholder:tracking-[0.3em]"
                                    autoFocus
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading || otp.length < 6}
                                className="w-full py-4 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold text-lg hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 shadow-[0_0_30px_-5px_rgba(16,185,129,0.4)]"
                            >
                                {isLoading ? (
                                    <><Loader2 size={20} className="animate-spin" /> Verifying...</>
                                ) : (
                                    <>Verify &amp; Login <ArrowRight size={16} /></>
                                )}
                            </button>
                        </form>
                    )}

                    {/* STEP 3: Success */}
                    {step === "done" && (
                        <div className="text-center py-6">
                            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                                <ShieldCheck size={32} className="text-emerald-500" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Welcome! 🌿</h3>
                            <p className="text-neutral-400 text-sm">Redirecting to your account...</p>
                        </div>
                    )}

                    {/* Error Display */}
                    {error && (
                        <p className="text-red-400 text-sm text-center mt-4 bg-red-500/10 border border-red-500/20 rounded-xl py-2 px-3">
                            {error}
                        </p>
                    )}

                    {/* Divider */}
                    {step === "phone" && (
                        <>
                            <div className="flex items-center gap-4 my-6">
                                <div className="flex-1 h-px bg-white/10" />
                                <span className="text-neutral-600 text-xs font-medium uppercase tracking-widest">or</span>
                                <div className="flex-1 h-px bg-white/10" />
                            </div>

                            {/* Google Sign-In */}
                            <button
                                onClick={handleGoogleLogin}
                                className="w-full py-3.5 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300 font-semibold text-sm hover:bg-white/[0.08] transition-all flex items-center justify-center gap-3"
                            >
                                <svg width="18" height="18" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                                </svg>
                                Continue with Google
                            </button>
                        </>
                    )}
                </div>

                {/* Privacy Footer */}
                <p className="text-center text-neutral-600 text-[11px] mt-6 leading-relaxed">
                    By logging in, you agree to our <Link href="/privacy" className="text-neutral-400 hover:text-white underline">Privacy Policy</Link>.
                    <br />Your farm data is yours. We never sell individual data.
                </p>
            </div>
        </div>
    );
}
