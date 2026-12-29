import { useEffect } from 'react'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { VeiraLogo } from '@/components/VeiraLogo'
import { getMeFn } from '@/features/onboarding/onboarding.functions'

export const Route = createFileRoute('/')({
  beforeLoad: async () => {
    try {
      const me = await getMeFn()
      if (me.needsOnboarding) {
        throw redirect({ to: '/onboarding' })
      }
      if (me.role === 'owner') throw redirect({ to: '/owner' })
      if (me.role === 'staff') throw redirect({ to: '/staff' })
      throw redirect({ to: '/member' })
    } catch (err) {
      if (err && typeof err === 'object' && 'to' in err) {
        throw err
      }
    }
  },
  component: LandingPage,
})

const STEPS = [
  {
    num: '01',
    title: 'Scan entrance QR',
    detail: 'Use the laminated sticker and today’s 4-digit desk PIN.',
  },
  {
    num: '02',
    title: 'Keep your Live Pass',
    detail: 'Bound to one phone with GCash reference tracking built in.',
  },
  {
    num: '03',
    title: 'Midnight auto-reset',
    detail: 'Floor sessions clear automatically at 11:59 PM PHT.',
  },
] as const

function LandingPage() {
  // When launched from an iOS/Android Home Screen shortcut, refresh any persisted
  // session client-side and return straight to the user's dashboard without forcing sign-in.
  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let cancelled = false
    const supabase = createBrowserSupabase()
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled || !data.session) return
      try {
        const me = await getMeFn()
        if (cancelled) return
        if (me.needsOnboarding) {
          window.location.replace('/onboarding')
        } else if (me.role === 'owner') {
          window.location.replace('/owner')
        } else if (me.role === 'staff') {
          window.location.replace('/staff')
        } else {
          window.location.replace('/member')
        }
      } catch {
        // stay on landing if session is truly invalid
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <VeiraLogo size={28} />
          <span className="text-xs font-bold uppercase tracking-[0.16em]">Veira</span>
        </div>
        <span
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: 'var(--fc-ink-faint)' }}
        >
          Invite-only
        </span>
      </header>

      <section className="my-12 space-y-8">
        <div className="space-y-3">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--heat-80)' }}
          >
            Gym Management App
          </p>
          <h1 className="fc-display text-[34px] sm:text-[40px]">
            Check in faster. Skip the paper logbook.
          </h1>
          <p className="max-w-md text-sm leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
            Scan your gym’s entrance QR, enter today’s PIN, and keep your membership pass on your phone.
          </p>
        </div>

        <div>
          <Link
            to="/login"
            className="fc-action-btn inline-flex w-full items-center justify-center gap-2 px-5 py-3.5 text-sm sm:w-auto sm:min-w-[260px]"
          >
            Register / Member Sign In
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="fc-lit-rule" />

        <ol className="fc-hairline-list">
          {STEPS.map((step) => (
            <li key={step.num} className="grid grid-cols-[2.25rem_1fr] items-baseline gap-2 py-3.5">
              <span
                className="font-mono text-[11px] font-semibold tabular-nums"
                style={{ color: 'var(--heat-80)' }}
              >
                {step.num}
              </span>
              <div>
                <p className="text-sm font-semibold">{step.title}</p>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  {step.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <footer
        className="flex items-center gap-1.5 text-[11px]"
        style={{ color: 'var(--fc-ink-faint)' }}
      >
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--heat-80)' }} />
        <span>R.A. 10173 privacy-minimized · Veira v0.1.0</span>
      </footer>
    </main>
  )
}
