import { useState, type FormEvent } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button, Input, Label, TextField } from '@heroui/react'
import { Mail, ShieldCheck, ArrowRight } from 'lucide-react'
import { VeiraLogo } from '@/components/VeiraLogo'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'password' | 'magic'>('password')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const configured = isSupabaseConfigured()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)

    if (!configured) {
      setError('Supabase environment variables are not configured yet. Add them to .env to sign in.')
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
        setMessage('Magic link sent! Check your email inbox to continue.')
        return
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (signInErr) throw signInErr
      navigate({ to: '/' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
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

        <div className="mb-5 flex gap-1.5 rounded-full border p-1" style={{ borderColor: 'var(--fc-rule)', background: 'rgba(255,255,255,0.03)' }}>
          <button
            type="button"
            onClick={() => {
              setMode('password')
              setError(null)
              setMessage(null)
            }}
            className="flex-1 rounded-full py-2 text-xs font-semibold transition-colors"
            style={{
              background: mode === 'password' ? 'var(--fc-action)' : 'transparent',
              color: mode === 'password' ? 'var(--fc-on-action)' : 'var(--fc-ink-soft)',
            }}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('magic')
              setError(null)
              setMessage(null)
            }}
            className="flex-1 rounded-full py-2 text-xs font-semibold transition-colors"
            style={{
              background: mode === 'magic' ? 'var(--fc-action)' : 'transparent',
              color: mode === 'magic' ? 'var(--fc-on-action)' : 'var(--fc-ink-soft)',
            }}
          >
            Magic Link
          </button>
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

          {mode === 'password' && (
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
                autoComplete="current-password"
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
            ) : (
              <>
                Sign In
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        {!configured && (
          <div className="mt-5 rounded-xl border border-orange-500/30 bg-orange-500/10 p-3 text-xs text-orange-200">
            <p className="font-medium">Preview Setup Required</p>
            <p className="mt-1 text-orange-200/80">
              Add your Supabase environment variables to connect live authentication.
            </p>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
          <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--heat-80)' }} />
          R.A. 10173 privacy-minimized · Veira v0.1.0
        </div>
      </div>
    </div>
  )
}
