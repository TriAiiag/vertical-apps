'use client'
import posthog from 'posthog-js'
import { PostHogProvider } from 'posthog-js/react'
import { ReactNode } from 'react'
import { usePathname } from 'next/navigation'

if (typeof window !== 'undefined') {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (key && key.startsWith('phc_')) {
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: false,
      capture_pageleave: true,
      // 🛡️ WAVE 3: Enable visual observability (V2 Privacy)
      session_recording: {
        maskAllInputs: false, // Privacy: false allows search tracking. Passwords are still masked natively.
        maskTextSelector: '.ph-no-capture', // Targeted privacy for PII fields
      }
    });
  } else {
    console.warn("[PostHog] Client initialization skipped: NEXT_PUBLIC_POSTHOG_KEY is missing or invalid.");
  }
}

export function CSPostHogProvider({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    if (pathname?.startsWith('/admin')) return <>{children}</>;
    return <PostHogProvider client={posthog}>{children}</PostHogProvider>
}
