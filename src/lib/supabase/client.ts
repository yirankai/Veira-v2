import { createBrowserClient } from '@supabase/ssr'

const PERSISTENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 400 // 400 days (browser max)

export function isSupabaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  )
}

export function createBrowserSupabase() {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in environment.'
    )
  }

  const isHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:'

  return createBrowserClient(url, key, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      maxAge: PERSISTENT_COOKIE_MAX_AGE,
      secure: isHttps,
    },
  })
}
