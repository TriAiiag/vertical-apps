import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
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
