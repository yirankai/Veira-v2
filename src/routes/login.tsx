import { useState, type FormEvent } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button, Input, Label, TextField } from '@heroui/react'
import { Mail, QrCode, ShieldCheck, ArrowRight } from 'lucide-react'
import { GymHeroScene3D } from '@/components/three/GymHeroScene3D'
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0a0d12] px-4 py-12">
      <GymHeroScene3D />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#121720]/90 p-7 shadow-2xl backdrop-blur-md">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
            <QrCode className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Veira</h1>
            <p className="text-xs text-slate-400">Gym Management &amp; Digital Logbook</p>
          </div>
        </div>

        <div className="mb-5 flex gap-2 rounded-xl bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('password')
              setError(null)
              setMessage(null)
            }}
            className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
              mode === 'password'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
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
            className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
              mode === 'magic'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Magic Link
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <TextField name="email" type="email" isRequired value={email} onChange={setEmail}>
            <Label className="text-xs text-slate-300">Email address</Label>
            <Input
              placeholder="you@example.com"
              autoComplete="email"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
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
              <Label className="text-xs text-slate-300">Password</Label>
              <Input
                placeholder="••••••••"
                autoComplete="current-password"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </TextField>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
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
          <div className="mt-5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
            <p className="font-medium">Demo Preview Mode</p>
            <p className="mt-1 text-amber-200/80">
              No live Supabase URL is connected. You can still inspect the UI flows once configured with your project keys.
            </p>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500/80" />
          R.A. 10173 privacy-minimized
        </div>
      </div>
    </div>
  )
}
