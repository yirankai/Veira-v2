import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { Button } from '@heroui/react'
import { Clock, QrCode, ShieldCheck, Smartphone } from 'lucide-react'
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
      if (me.role === 'member') throw redirect({ to: '/member' })
    } catch (err) {
      // Allow re-throwing TanStack Router redirects
      if (err && typeof err === 'object' && 'to' in err) {
        throw err
      }
      // Unauthenticated or unconfigured env: show clean landing
    }
  },
  component: LandingPage,
})

function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-7 px-6 py-12 text-center">
      <div className="flex flex-col items-center gap-3">
        <VeiraLogo size={54} />
        <div className="space-y-1">
          <h1 className="fc-display text-3xl tracking-tight">Veira</h1>
          <p className="text-xs font-medium tracking-[0.06em]" style={{ color: 'var(--fc-ink-soft)' }}>
            Gym Management App
          </p>
        </div>
        <p className="max-w-xs text-sm leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
          Scan the entrance QR sticker, enter today’s PIN, and keep your Live Pass on your phone.
        </p>
      </div>

      <div className="grid w-full grid-cols-3 gap-2.5 text-left">
        <div className="fc-card p-3.5">
          <QrCode className="mb-2 h-4 w-4" style={{ color: 'var(--heat-62)' }} />
          <p className="text-[11px] font-semibold">Entrance QR</p>
          <p className="mt-0.5 text-[10px]" style={{ color: 'var(--fc-ink-faint)' }}>
            Daily PIN
          </p>
        </div>
        <div className="fc-card p-3.5">
          <Smartphone className="mb-2 h-4 w-4" style={{ color: 'var(--heat-80)' }} />
          <p className="text-[11px] font-semibold">Live Pass</p>
          <p className="mt-0.5 text-[10px]" style={{ color: 'var(--fc-ink-faint)' }}>
            GCash ready
          </p>
        </div>
        <div className="fc-card p-3.5">
          <Clock className="mb-2 h-4 w-4" style={{ color: 'var(--fc-paid)' }} />
          <p className="text-[11px] font-semibold">Auto Reset</p>
          <p className="mt-0.5 text-[10px]" style={{ color: 'var(--fc-ink-faint)' }}>
            Midnight PHT
          </p>
        </div>
      </div>

      <div className="flex w-full flex-col gap-3">
        <Link to="/login" className="w-full">
          <Button className="w-full" variant="primary">
            Register / Member Sign In
          </Button>
        </Link>
        <p
          className="inline-flex items-center justify-center gap-1.5 text-[11px]"
          style={{ color: 'var(--fc-ink-faint)' }}
        >
          <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--heat-80)' }} />
          R.A. 10173 privacy-minimized · Veira v0.1.0
        </p>
      </div>
    </main>
  )
}
