'use client';

import { useReportWebVitals } from 'next/web-vitals';
import posthog from 'posthog-js';

export function WebVitals() {
  useReportWebVitals((metric) => {
    // V2 FinOps Sampling: Only send Web Vitals to PostHog for 5% of page views
    // This prevents burning the analytics SaaS budget on high-traffic days.
    const SAMPLING_RATE = 0.05;
    
    if (Math.random() < SAMPLING_RATE) {
      posthog.capture(metric.name, {
        value: metric.value,
        label: metric.label,
        id: metric.id,
        startTime: metric.startTime,
        // Send the URL so we know exactly which page is slow
        url: window.location.href,
      });
    }
  });

  return null;
}
