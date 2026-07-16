import posthog from 'posthog-js'
import { PostHogProvider } from 'posthog-js/react'
import { ReactNode } from 'react'

if (typeof window !== 'undefined') {
  const key = import.meta.env.VITE_POSTHOG_KEY;
  if (key && key.startsWith('phc_')) {
    posthog.init(key, {
      api_host: import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: true,
      persistence: 'localStorage',
      autocapture: true,
    })
  } else {
    console.warn("[PostHog] Native Client initialization skipped: VITE_POSTHOG_KEY is missing or invalid.");
  }
}

export function CSPostHogProvider({ children }: { children: ReactNode }) {
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>
}
