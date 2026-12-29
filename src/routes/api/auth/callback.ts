import { createFileRoute } from '@tanstack/react-router'
import { createServerSupabase } from '@/lib/supabase/server'
import { createAdminSupabase } from '@/lib/supabase/admin'

export const Route = createFileRoute('/api/auth/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const code = url.searchParams.get('code')
        const tokenHash = url.searchParams.get('token_hash')
        const otpType = url.searchParams.get('type') as
          | 'magiclink'
          | 'email'
          | 'signup'
          | 'recovery'
          | null
        const next = url.searchParams.get('next') || '/'

        const supabase = createServerSupabase()

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) {
            return Response.redirect(
              new URL(`/login?error=${encodeURIComponent(error.message)}`, url.origin),
              302
            )
          }
        } else if (tokenHash && otpType) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          })
          if (error) {
            return Response.redirect(
              new URL(`/login?error=${encodeURIComponent(error.message)}`, url.origin),
              302
            )
          }
        } else {
          return Response.redirect(
            new URL('/login?error=missing_code', url.origin),
            302
          )
        }

        const { data: userData } = await supabase.auth.getUser()
        const userId = userData?.user?.id
        if (!userId) {
          return Response.redirect(
            new URL('/login?error=session_failed', url.origin),
            302
          )
        }

        let destination = next.startsWith('/') ? next : '/'
        if (destination === '/') {
          try {
            const admin = createAdminSupabase()
            const [{ data: profile }, { data: membership }] = await Promise.all([
              admin
                .from('profiles')
                .select('privacy_accepted_at, device_id_hash')
                .eq('id', userId)
                .maybeSingle(),
              admin
                .from('gym_memberships')
                .select('role')
                .eq('user_id', userId)
                .eq('status', 'active')
                .order('created_at', { ascending: true })
                .limit(1)
                .maybeSingle(),
            ])

            if (!profile?.privacy_accepted_at || !profile?.device_id_hash) {
              destination = '/onboarding'
            } else if (membership?.role === 'owner') {
              destination = '/owner'
            } else if (membership?.role === 'staff') {
              destination = '/staff'
            } else {
              destination = '/member'
            }
          } catch {
            destination = '/onboarding'
          }
        }

        return Response.redirect(new URL(destination, url.origin), 302)
      },
    },
  },
})
