import './sentry';
import { StrictMode } from 'react'
import i18n from 'i18next'
import { createRoot } from 'react-dom/client'
import { CSPostHogProvider } from './components/providers/posthog-provider.tsx'
import { JayeoneErrorBoundary } from './components/shared/error-boundary.tsx'
import { setVaultAdapter, createIdbAdapter } from '@jayeone/shared-logic'
import './index.css'
import './i18n'
import App from './App.tsx'

import { defineCustomElements } from '@ionic/pwa-elements/loader';

// Initialize local-first vault for the browser
setVaultAdapter(createIdbAdapter());

// Register PWA elements for web camera support
defineCustomElements(window);

function renderApp() {
  i18n.off('initialized', renderApp)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <CSPostHogProvider>
        <JayeoneErrorBoundary>
          <App />
        </JayeoneErrorBoundary>
      </CSPostHogProvider>
    </StrictMode>,
  )
}

if (i18n.isInitialized) {
  renderApp()
} else {
  i18n.on('initialized', renderApp)
}
