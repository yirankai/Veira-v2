import { useEffect, useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Button, Input, Label, TextField } from '@heroui/react'
import { ArrowRight, Mail, ShieldCheck, UserPlus } from 'lucide-react'
import { VeiraLogo } from '@/components/VeiraLogo'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { getMeFn } from '@/features/onboarding/onboarding.functions'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'password' | 'signup' | 'magic'>('password')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const configured = isSupabaseConfigured()

  const routeAfterAuth = async () => {
    try {
      const me = await getMeFn()
      if (me.needsOnboarding) {
        window.location.assign('/onboarding')
        return
      }
      if (me.role === 'owner') {
        window.location.assign('/owner')
        return
      }
      if (me.role === 'staff') {
        window.location.assign('/staff')
        return
      }
      window.location.assign('/member')
    } catch {
      // Fallback: full navigation to /member or /onboarding
      window.location.assign('/onboarding')
    }
  }

  useEffect(() => {
    if (!configured) return
    const params = new URLSearchParams(window.location.search)
    const errParam = params.get('error')
    if (errParam) {
      if (errParam === 'missing_code') {
        setError('That email link expired or was opened in a different browser. Please sign in with Password or request a new link.')
      } else {
        setError(decodeURIComponent(errParam))
      }
    }

    // Handle implicit hash tokens (#access_token=...) if Supabase returns them directly
    if (window.location.hash && window.location.hash.includes('access_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1))
      const accessToken = hashParams.get('access_token')
      const refreshToken = hashParams.get('refresh_token')
      if (accessToken && refreshToken) {
        setLoading(true)
        const supabase = createBrowserSupabase()
        void supabase.auth
          .setSession({ access_token: accessToken, refresh_token: refreshToken })
          .then(async ({ error: sErr }) => {
            if (sErr) {
              setError(sErr.message)
              setLoading(false)
              return
            }
            window.history.replaceState({}, document.title, '/login')
            await routeAfterAuth()
          })
      }
    }
  }, [configured])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)

    if (!configured) {
      setError('Supabase environment variables are not configured yet.')
      return
    }

    setLoading(true)
    try {
      const supabase = createBrowserSupabase()

      if (mode === 'magic') {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: `${window.location.origin}/api/auth/callback`,
          },
        })
        if (otpErr) throw otpErr
        setMessage('Magic link sent! Open it on this same browser/phone to finish signing in.')
        setLoading(false)
        return
      }

      if (mode === 'signup') {
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/api/auth/callback`,
          },
        })
        if (signUpErr) throw signUpErr
        if (signUpData.session) {
          await routeAfterAuth()
          return
        }
        setMessage('Account created! Check your email to confirm, then sign in.')
        setLoading(false)
        return
      }

      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (signInErr) throw signInErr
      if (!signInData.session) {
        throw new Error('Could not establish a session. Please try again.')
      }

      await routeAfterAuth()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="fc-card relative z-10 w-full max-w-md p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <VeiraLogo size={38} />
          <div>
            <p className="text-[10px] font-semibold tracking-[0.16em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
              Veira
            </p>
            <h1 className="fc-display text-xl tracking-tight">Gym Management App</h1>
          </div>
        </div>

        <div className="fc-lit-rule mb-5" />

        <div
          className="mb-5 flex gap-1 rounded-full border p-1"
          style={{ borderColor: 'var(--fc-rule)', background: 'rgba(255,255,255,0.03)' }}
        >
          {(
            [
              ['password', 'Sign In'],
              ['signup', 'Sign Up'],
              ['magic', 'Magic Link'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setMode(key)
                setError(null)
                setMessage(null)
              }}
              className="flex-1 rounded-full py-2 text-xs font-semibold transition-colors"
              style={{
                background: mode === key ? 'var(--fc-action)' : 'transparent',
                color: mode === key ? 'var(--fc-on-action)' : 'var(--fc-ink-soft)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <TextField name="email" type="email" isRequired value={email} onChange={setEmail}>
            <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Email address</Label>
            <Input
              placeholder="you@example.com"
              autoComplete="email"
              className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm focus:border-[#ff6b1a] focus:outline-none"
              style={{ borderColor: 'var(--fc-rule)', background: 'rgba(0,0,0,0.28)', color: 'var(--fc-ink)' }}
            />
          </TextField>

          {mode !== 'magic' && (
            <TextField
              name="password"
              type="password"
              isRequired
              value={password}
              onChange={setPassword}
            >
              <Label className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>Password</Label>
              <Input
                placeholder="••••••••"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm focus:border-[#ff6b1a] focus:outline-none"
                style={{ borderColor: 'var(--fc-rule)', background: 'rgba(0,0,0,0.28)', color: 'var(--fc-ink)' }}
              />
            </TextField>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {message}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            isPending={loading}
          >
            {mode === 'magic' ? (
              <>
                <Mail className="mr-2 h-4 w-4" />
                Send Magic Link
              </>
            ) : mode === 'signup' ? (
              <>
                <UserPlus className="mr-2 h-4 w-4" />
                Create Member Account
              </>
            ) : (
              <>
                Sign In
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
          <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--heat-80)' }} />
          R.A. 10173 privacy-minimized · Veira v0.1.0
        </div>
      </div>
    </div>
  )
}
