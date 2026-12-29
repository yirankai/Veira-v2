import { createClient } from '@supabase/supabase-js'

/**
 * Server-only privileged Supabase client using SUPABASE_SECRET_KEY.
 * Import ONLY inside createServerFn / API route server handlers.
 */
export function createAdminSupabase() {
  if (typeof window !== 'undefined') {
    throw new Error('createAdminSupabase MUST NEVER be imported or executed in the browser.')
  }

  const url = process.env.VITE_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY

  if (!url || !secretKey) {
    throw new Error('Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY on server.')
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}
