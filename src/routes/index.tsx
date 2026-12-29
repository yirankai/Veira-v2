import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { Button } from '@heroui/react'
import { Activity, QrCode, ShieldCheck, Smartphone, Users } from 'lucide-react'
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
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-7 px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
        <QrCode className="h-8 w-8 text-emerald-400" />
      </div>

      <div className="space-y-2.5">
        <h1 className="text-3xl font-bold tracking-tight text-white">Veira</h1>
        <p className="text-sm leading-relaxed text-slate-400">
          Paperless membership ledger &amp; vicinity-triggered live floor board for local gyms in Cebu, Philippines.
        </p>
      </div>

      <div className="grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-[#121720] p-3.5">
          <QrCode className="mb-2 h-4 w-4 text-emerald-400" />
          <p className="text-xs font-semibold text-white">30s Rotating QR</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121720] p-3.5">
          <Activity className="mb-2 h-4 w-4 text-amber-400" />
          <p className="text-xs font-semibold text-white">Live Floor Only</p>
          <p className="mt-1 text-[11px] text-slate-400">No ghost sessions</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121720] p-3.5">
          <Smartphone className="mb-2 h-4 w-4 text-sky-400" />
          <p className="text-xs font-semibold text-white">1-Tap GCash Ping</p>
          <p className="mt-1 text-[11px] text-slate-400">Append-only ledger</p>
        </div>
      </div>

      <div className="flex w-full flex-col gap-3">
        <Link to="/login" className="w-full">
          <Button className="w-full" variant="primary">
            <ShieldCheck className="mr-2 h-4 w-4" />
            Sign In to Veira
          </Button>
        </Link>
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400">
          <Link to="/staff" className="hover:text-emerald-300">
            Staff Floor
          </Link>
          <span>·</span>
          <Link to="/member" className="hover:text-emerald-300">
            Member Pass
          </Link>
          <span>·</span>
          <Link to="/owner" className="hover:text-emerald-300">
            Owner Console
          </Link>
        </div>
        <p className="inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <Users className="h-3.5 w-3.5" />
          R.A. 10173 privacy-minimized · Strict Asia/Manila standing
        </p>
      </div>
    </main>
  )
}
