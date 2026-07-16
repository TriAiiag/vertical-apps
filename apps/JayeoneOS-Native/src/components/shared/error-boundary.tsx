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
    console.error('Uncaught native error:', error, errorInfo)
    
    // High-fidelity mobile telemetry: Send to PostHog for real-time diagnostic triage
    posthog.capture('$exception', {
      message: error.message,
      stack: error.stack,
      component_stack: errorInfo.componentStack,
      system: 'JayeoneOS-Native'
    })
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-emerald-50 text-slate-900 font-sans">
          <div className="max-w-md w-full p-10 bg-white rounded-[2.5rem] shadow-2xl border-4 border-emerald-100 text-center transform transition-all">
            <div className="w-24 h-24 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-8 shadow-inner">
              <svg className="w-12 h-12 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-3xl font-black text-slate-900 mb-4 tracking-tighter">Native Interrupt</h2>
            <p className="text-slate-500 mb-10 leading-relaxed font-medium">
              The Jayeone Native engine encountered a critical path error. Our engineers have been alerted via the sovereign observability grid.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-5 px-8 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-3xl transition-all shadow-xl shadow-emerald-600/40 active:scale-95 uppercase tracking-widest text-sm"
            >
              Restart Native Engine
            </button>
            <div className="mt-8 flex items-center justify-center space-x-2">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                Observability Active
              </span>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
