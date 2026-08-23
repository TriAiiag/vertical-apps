import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'
import * as Sentry from '@sentry/capacitor';
import * as SentryReact from '@sentry/react';

Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 0,
    release: import.meta.env.VITE_APP_VERSION,
}, SentryReact.init);
import { CSPostHogProvider } from './components/providers/posthog-provider.tsx'
import { JayeoneErrorBoundary } from './components/shared/error-boundary.tsx'
import { setVaultAdapter, createIdbAdapter } from '@jayeone/shared-logic'

// Initialize local-first vault for the browser
setVaultAdapter(createIdbAdapter());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CSPostHogProvider>
      <JayeoneErrorBoundary>
        <App />
      </JayeoneErrorBoundary>
    </CSPostHogProvider>
  </StrictMode>,
)
