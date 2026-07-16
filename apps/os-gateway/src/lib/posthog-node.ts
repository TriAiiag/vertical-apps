import { PostHog } from 'posthog-node'

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY
const posthogNodeClient = (posthogKey && posthogKey.startsWith('phc_'))
  ? new PostHog(
      posthogKey,
      { host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com' }
    )
  : null

// Ensure all events are flushed before the process exits (important for serverless/Lambda)
export async function captureAIEvent(distinctId: string, event: string, properties: any) {
  if (!posthogNodeClient) return

  posthogNodeClient.capture({
    distinctId,
    event,
    properties: {
      ...properties,
      $groups: { project: 'jayeone-os' },
      env: process.env.NODE_ENV
    }
  })
  
  // In a longer running process, we'd rely on the background flusher.
  // In Next.js API routes (especially on Vercel), we might want to flush immediately.
  await posthogNodeClient.flush()
}

export async function isFeatureEnabled(featureKey: string, distinctId: string): Promise<boolean> {
  if (!posthogNodeClient) return false

  try {
    return !!(await posthogNodeClient.isFeatureEnabled(featureKey, distinctId));
  } catch (err) {
    console.error(`[PostHog] Error checking feature flag ${featureKey}:`, err);
    return false; // Fail safe (disabled)
  }
}

export default posthogNodeClient
