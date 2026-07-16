'use client'
import React, { Component, ErrorInfo, ReactNode } from 'react'
import posthog from 'posthog-js'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

export class JayeoneErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  }

  public static getDerivedStateFromError(_: Error): State {
    return { hasError: true }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo)
    
    // Professional-grade error catchment: Send to PostHog for real-time diagnostic analysis
    if (typeof window !== 'undefined') {
      posthog.capture('$exception', {
        message: error.message,
        stack: error.stack,
        component_stack: errorInfo.componentStack,
        system: 'JayeoneOS-Gateway'
      });

      // 🛡️ WAVE 3: Internal Observability Redundancy
      fetch('/api/logs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
              level: 'CRITICAL',
              message: `Frontend Exception: ${error.message}`,
              source: 'frontend',
              details: {
                  stack: error.stack,
                  componentStack: errorInfo.componentStack,
                  url: window.location.href,
                  userAgent: navigator.userAgent
              }
          })
      }).catch(err => console.warn('[Error-Boundary] Internal logging failed', err));
    }
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-900 font-sans">
          <div className="max-w-md w-full p-10 bg-white dark:bg-slate-800 rounded-[2rem] shadow-2xl border border-slate-200 dark:border-slate-700 text-center transform transition-all">
            <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-3xl flex items-center justify-center mx-auto mb-8 rotate-3">
              <svg className="w-10 h-10 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white mb-3 tracking-tight">System Interruption</h2>
            <p className="text-slate-600 dark:text-slate-400 mb-10 leading-relaxed">
              Jayeone OS encountered an unexpected error. Our engineering team has been notified via the observability pulse.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold rounded-2xl transition-all shadow-xl shadow-emerald-600/30 active:scale-[0.98]"
            >
              Restart Jayeone OS
            </button>
            <p className="mt-6 text-xs text-slate-400 dark:text-slate-500 uppercase tracking-widest font-semibold">
              Trace ID: {typeof window !== 'undefined' ? posthog.get_distinct_id().slice(0, 8) : 'Pending'}
            </p>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
