'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCcw, Home, WifiOff } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    // Check if the error is actually just a dropped internet connection
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOffline(true);
    } else {
      // Only capture the exception if we are online (Sentry handles offline queuing, but this saves immediate noise)
      Sentry.captureException(error);
    }
    console.error('JayeoneOS Gateway Error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-6 font-sans">
      <div className="max-w-md w-full">
        {/* Glassmorphic Card */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2.5rem] p-10 shadow-2xl relative overflow-hidden group">
          {/* Background Glow */}
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl group-hover:bg-emerald-500/20 transition-all duration-700" />
          
          <div className="relative z-10 text-center">
            <div className="w-20 h-20 bg-red-500/10 rounded-3xl flex items-center justify-center mx-auto mb-8 animate-pulse">
              {isOffline ? (
                <WifiOff className="w-10 h-10 text-orange-500" />
              ) : (
                <AlertTriangle className="w-10 h-10 text-red-500" />
              )}
            </div>

            <h1 className="text-3xl font-black text-white mb-4 tracking-tight">
              {isOffline ? 'Connection Lost' : 'Sovereign Interruption'}
            </h1>
            
            <p className="text-neutral-400 text-lg leading-relaxed mb-10">
              {isOffline 
                ? 'You have lost internet connection. Please check your network and try again.'
                : 'Jayeone OS encountered an unexpected synchronization error. Your session data remains protected in the local vault.'}
            </p>

            <div className="space-y-4">
              <button
                onClick={() => reset()}
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold py-5 rounded-2xl transition-all active:scale-95 flex items-center justify-center gap-3 shadow-xl shadow-emerald-500/20"
              >
                <RefreshCcw className="w-5 h-5" />
                Resume Operation
              </button>

              <button
                onClick={() => window.location.href = '/'}
                className="w-full bg-white/5 hover:bg-white/10 text-white font-semibold py-5 rounded-2xl transition-all flex items-center justify-center gap-3 border border-white/5"
              >
                <Home className="w-5 h-5" />
                Return to Dashboard
              </button>
            </div>

            {error.digest && (
              <div className="mt-8 pt-8 border-t border-white/5">
                <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-white/20">
                  Trace ID: {error.digest}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
