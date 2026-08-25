'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'

/**
 * 🔐 SECURITY FIX (MK-10): Remove admin service role key usage from the
 * marketing site (triaiiag-web).
 *
 * WHAT WAS WRONG
 *   The previous implementation dynamically imported @supabase/supabase-js and
 *   instantiated an admin client with admin service key directly inside a
 *   public-facing marketing deployment.
 *
 * NEW ARCHITECTURE
 *   1. The marketing site authenticates the user with their OWN session
 *      (anon key + user JWT cookie). The admin service key is no longer in
 *      this app's environment at all.
 *   2. For privileged operations (insert / revoke api_keys — which RLS
 *      forbids clients from doing directly), the marketing site delegates
 *      to os-gateway — a separate, hardened deployment behind server-side authentication.
 *   3. The user's Supabase access_token is forwarded as a Bearer header so
 *      the gateway can re-verify identity and enforce `user_id = $user.id`
 *      server-side.
 */

const GATEWAY_URL = process.env.OS_GATEWAY_URL;
const GATEWAY_API_KEY = process.env.OS_GATEWAY_API_KEY;

if (typeof window === 'undefined') {
  if (!GATEWAY_URL || !GATEWAY_API_KEY) {
    console.error(
      '[api-keys] OS_GATEWAY_URL / OS_GATEWAY_API_KEY not configured. ' +
      'api_keys operations will fail until the gateway env is set.'
    );
  }
}

/**
 * Calls os-gateway to perform a privileged api_keys operation.
 */
async function callGateway<T = any>(
  path: string,
  userAccessToken: string,
  body: Record<string, unknown>
): Promise<{ data?: T; error?: string }> {
  if (!GATEWAY_URL || !GATEWAY_API_KEY) {
    return { error: 'Server misconfigured: key management service unavailable.' };
  }

  try {
    const res = await fetch(`${GATEWAY_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAccessToken}`,
        'x-gateway-secret': GATEWAY_API_KEY,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    let json: any = null;
    try {
      json = await res.json();
    } catch {
      return { error: `Key management service returned ${res.status}` };
    }

    if (!res.ok) {
      return { error: json?.error || `Key management service returned ${res.status}` };
    }

    return { data: json as T };
  } catch (err: any) {
    console.error('[api-keys] Gateway call failed:', err);
    return { error: 'Unable to reach key management service.' };
  }
}

export async function generateApiKey(name: string) {
  const supabase = await createClient();

  // 1. Authenticate user with their OWN session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: 'Unauthorized' };
  }

  // 2. Validate input
  if (!name || name.trim().length === 0 || name.length > 255) {
    return { error: 'Invalid name' };
  }

  // 3. Retrieve the user's current access token.
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !sessionData?.session?.access_token) {
    return { error: 'Session expired. Please sign in again.' };
  }

  // 4. Delegate key generation to os-gateway.
  const { data, error } = await callGateway<{ rawKey: string }>(
    '/api/api-keys/generate',
    sessionData.session.access_token,
    { name: name.trim() }
  );

  if (error) {
    return { error };
  }

  // 5. Purge UI cache so the new key appears in the dashboard list.
  revalidatePath('/dashboard');

  // 6. Return exactly once
  return { success: true, rawKey: data!.rawKey };
}

export async function revokeApiKey(keyId: string) {
  const supabase = await createClient();

  // 1. Authenticate user
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { error: 'Unauthorized' };
  }

  // 2. Validate input
  if (!keyId || typeof keyId !== 'string' || keyId.length > 64) {
    return { error: 'Invalid key id' };
  }

  // 3. Retrieve the user's access token for gateway re-authentication.
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !sessionData?.session?.access_token) {
    return { error: 'Session expired. Please sign in again.' };
  }

  // 4. Delegate revocation to os-gateway.
  const { error } = await callGateway(
    '/api/api-keys/revoke',
    sessionData.session.access_token,
    { keyId }
  );

  if (error) {
    return { error };
  }

  // 5. Purge UI cache
  revalidatePath('/dashboard');

  return { success: true };
}

