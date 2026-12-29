import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { getCookies, setCookie } from '@tanstack/react-start/server'

/**
 * Per-request server Supabase client (never cached in module scope for Fluid Compute).
 */
export function createServerSupabase() {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY on server.'
    )
  }

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        const parsed = getCookies()
        return Object.entries(parsed).map(([name, value]) => ({ name, value }))
      },
      setAll(
        cookiesToSet: Array<{
          name: string
          value: string
          options: CookieOptions
        }>
      ) {
        for (const { name, value, options } of cookiesToSet) {
          setCookie(name, value, options)
        }
      },
    },
  })
}
