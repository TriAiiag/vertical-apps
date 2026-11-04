"use client";

// ─── WHY THIS WAS REWRITTEN ──────────────────────────────────────────────────
//
// Old behaviour (broken):
//   1. Password compared in the browser against NEXT_PUBLIC_ADMIN_PASSWORD
//      → env var is public, visible in JS bundle and DevTools
//   2. Auth state stored as sessionStorage 'true' string
//      → sessionStorage.setItem('jayeone-admin-auth','true') = full admin access
//   3. Zero server involvement — no HTTP-only cookie, no JWT, no expiry
//
// New behaviour:
//   1. Password sent to POST /api/admin/auth — server hashes + compares
//   2. On success, server sets HTTP-only cookie — JS cannot read or forge it
//   3. On every page load, GET /api/admin/auth verifies the cookie server-side
//   4. 5-attempt rate limit enforced at the API layer
//
// SETUP: See /api/admin/auth/route.ts for the ADMIN_PASSWORD_HASH env var setup.

import { useState, useEffect } from "react";
import { Lock, ArrowRight, ShieldAlert, Loader2 } from "lucide-react";

export function AdminGate({ children }: { children: React.ReactNode }) {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [checking, setChecking] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // On mount: ask the server whether the HTTP-only cookie is valid.
    // The browser never sees the cookie value — it's just sent automatically.
    useEffect(() => {
        fetch("/api/admin/auth", { method: "GET" })
            .then((res) => {
                if (res.ok) setIsAuthenticated(true);
            })
            .catch(() => {
                // Network error — fail closed (show login form)
            })
            .finally(() => setChecking(false));
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setIsSubmitting(true);

        try {
            const res = await fetch("/api/admin/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                // Password goes to the server — never compared in the browser
                body: JSON.stringify({ password }),
            });

            const data = await res.json();

            if (res.ok && data.success) {
                // Server set the HTTP-only cookie — we just need to update UI state.
                // The cookie is invisible to JS — no need to store anything locally.
                setIsAuthenticated(true);
            } else if (res.status === 429) {
                setError("Too many attempts. Please wait a minute.");
                setPassword("");
            } else {
                setError(data.error || "Wrong password. Contact the farm owner.");
                setPassword("");
            }
        } catch {
            setError("Connection error. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    };

    if (checking) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
                <div className="animate-pulse text-neutral-600">Checking access...</div>
            </div>
        );
    }

    if (isAuthenticated) {
        return <>{children}</>;
    }

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white flex items-center justify-center p-6 relative overflow-hidden">
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-red-500/5 blur-[150px] rounded-full pointer-events-none" />

            <div className="w-full max-w-sm">
                <div className="text-center mb-8">
                    <div className="w-16 h-16 rounded-full bg-amber-500/10 border-2 border-amber-500/20 flex items-center justify-center mx-auto mb-4">
                        <ShieldAlert size={28} className="text-amber-500" />
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight mb-2">Farmer Portal</h1>
                    <p className="text-neutral-500 text-sm">This area is restricted to farm owners only</p>
                </div>

                <form
                    onSubmit={handleLogin}
                    className="bg-white/[0.03] border border-white/10 backdrop-blur-xl rounded-3xl p-8"
                >
                    <label htmlFor="admin-gate-password" className="text-xs font-semibold text-neutral-400 tracking-widest uppercase mb-2 block">
                        Admin Password
                    </label>
                    <input
                        id="admin-gate-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter farm password"
                        className="w-full bg-white/[0.05] border border-white/10 text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-amber-500/50 transition-all text-lg mb-4 placeholder:text-neutral-600"
                        autoFocus
                        disabled={isSubmitting}
                    />

                    {error && (
                        <p className="text-red-400 text-sm mb-4 bg-red-500/10 border border-red-500/20 rounded-xl py-2 px-3 text-center">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={!password || isSubmitting}
                        className="w-full py-3.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-black font-bold text-base hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-30 flex items-center justify-center gap-2"
                    >
                        {isSubmitting ? (
                            <Loader2 size={16} className="animate-spin" />
                        ) : (
                            <Lock size={16} />
                        )}
                        {isSubmitting ? "Checking..." : "Enter Farm Portal"}
                        {!isSubmitting && <ArrowRight size={16} />}
                    </button>
                </form>
            </div>
        </div>
    );
}
