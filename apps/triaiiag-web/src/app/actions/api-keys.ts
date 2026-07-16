'use server'

import { createClient } from '@/utils/supabase/server'
import crypto from 'crypto'
import { revalidatePath } from 'next/cache'

export async function generateApiKey(name: string) {
  const supabase = await createClient()

  // 1. Authenticate user
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return { error: 'Unauthorized' }
  }

  // 2. Validate input
  if (!name || name.trim().length === 0 || name.length > 255) {
    return { error: 'Invalid name' }
  }

  try {
    // 3. Generate secure high-entropy token
    const rawSecret = crypto.randomBytes(32).toString('hex')
    const prefix = 'tr_live_' + rawSecret.substring(0, 4) + '...'
    
    // 4. Hash the token with pure SHA-256
    const key_hash = crypto.createHash('sha256').update(rawSecret).digest('hex')

    // 5. Insert into database using service_role-like elevated privileges or let RLS handle it?
    // Wait, V114 plan says: "Wrap service_role insertion in try/catch. Append .throwOnError() to the insert query."
    // Because RLS forbids clients from inserting into api_keys.
    // However, the `createClient()` from `@/utils/supabase/server` typically creates an authenticated client, not a service_role client.
    // If we need service_role, we need `@supabase/supabase-js` with `process.env.SUPABASE_SERVICE_ROLE_KEY`.
    
    const { createClient: createSupabaseClient } = await import('@supabase/supabase-js')
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Missing Supabase Environment Variables')
    }
    
    const adminSupabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    )

    const { error: insertError } = await adminSupabase.from('api_keys').insert({
      user_id: user.id,
      name: name.trim(),
      key_hash: key_hash,
      prefix: prefix
    }).throwOnError()

    // 6. Purge UI Cache
    revalidatePath('/dashboard')

    // 7. Return exactly once
    return { success: true, rawKey: `tr_live_${rawSecret}` }
  } catch (error: any) {
    // 8. Handle Rate Limiting / Quota custom Postgres errors
    if (error.code === 'U0001') {
      return { error: 'Maximum limit of 25 active keys reached.' }
    }
    if (error.code === 'U0002') {
      return { error: 'Daily rate limit of 50 keys reached. Try again tomorrow.' }
    }
    console.error('generateApiKey Error:', error)
    return { error: 'An unexpected error occurred while generating the key.' }
  }
}

export async function revokeApiKey(keyId: string) {
  const supabase = await createClient()

  // 1. Authenticate user
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return { error: 'Unauthorized' }
  }

  try {
    const { createClient: createSupabaseClient } = await import('@supabase/supabase-js')
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Missing Supabase Environment Variables')
    }
    
    const adminSupabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    )

    // 2. Revoke using service role but enforcing user_id constraint
    await adminSupabase
      .from('api_keys')
      .update({ revoked: true })
      .eq('id', keyId)
      .eq('user_id', user.id)
      .throwOnError()

    // 3. Purge UI Cache
    revalidatePath('/dashboard')

    return { success: true }
  } catch (error) {
    console.error('revokeApiKey Error:', error)
    return { error: 'Failed to revoke key.' }
  }
}
