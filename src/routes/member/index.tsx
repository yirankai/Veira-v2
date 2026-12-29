import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import {
  Bell,
  Clock,
  LogOut,
  PlusCircle,
  QrCode,
  Receipt,
  ShieldCheck,
} from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { LivePassHalo3D } from '@/components/three/LivePassHalo3D'
import { LivePassBadge, ManilaLiveClock } from '@/components/LivePassBadge'
import { PushOptInBanner } from '@/features/push/PushOptInBanner'
import { PaymentProofModal } from '@/features/payments/PaymentProofModal'
import {
  extendOrCheckoutFn,
  getMyLivePassFn,
} from '@/features/checkin/checkin.functions'
import { formatManilaTime, formatPhp } from '@/lib/standing'

export const Route = createFileRoute('/member/')({
  component: MemberLivePassPage,
})

function MemberLivePassPage() {
  const qc = useQueryClient()
  const [proofOpen, setProofOpen] = useState(false)
  const [busyAction, setBusyAction] = useState<'extend' | 'checkout' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const passQuery = useQuery({
    queryKey: ['member-live-pass'],
    queryFn: () => getMyLivePassFn(),
    refetchInterval: 30_000,
  })

  const data = passQuery.data
  const standing = data?.standing.standing ?? 'paid'

  const handleSessionAction = async (action: 'extend' | 'checkout') => {
    if (!data?.activeCheckin?.id) return
    setBusyAction(action)
    setNotice(null)
    try {
      await extendOrCheckoutFn({
        data: { checkinId: data.activeCheckin.id, action },
      })
      setNotice(
        action === 'extend'
          ? 'Session extended by +60 minutes.'
          : 'You are checked out. Great workout!'
      )
      void qc.invalidateQueries({ queryKey: ['member-live-pass'] })
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update session.')
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <AppShell
      role="member"
      gymName={data?.gym.name}
      gymSlug={data?.gym.slug}
      userName={data?.profile?.nickname || data?.profile?.full_name}
    >
      <div className="mx-auto max-w-md space-y-5">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-[#141c28] to-[#0e131b] p-6 text-center shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-mono">{data?.membership.memberCode || 'IYT-DEMO'}</span>
            <ManilaLiveClock className="font-mono text-emerald-300" />
          </div>

          <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
            <LivePassHalo3D standing={standing} />
            <div className="relative z-10 flex h-28 w-28 flex-col items-center justify-center rounded-full border border-white/15 bg-[#0b1017]/90 shadow-inner">
              <span className="text-3xl font-bold text-white">
                {(data?.profile?.nickname || data?.profile?.full_name || 'M')
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <span className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                {data?.activeCheckin ? 'ON FLOOR' : 'OFF FLOOR'}
              </span>
            </div>
          </div>

          <h1 className="mt-3 text-xl font-bold tracking-tight text-white">
            {data?.profile?.full_name || 'Member Live Pass'}
          </h1>

          <div className="mt-2 flex items-center justify-center gap-2">
            <LivePassBadge
              standing={standing}
              daysPastDue={data?.standing.daysPastDue ?? 0}
            />
            {data?.membership && (
              <span className="text-xs text-slate-400">
                {formatPhp(data.membership.monthlyAmountPhp)}/mo
              </span>
            )}
          </div>

          <p className="mt-2 text-xs text-slate-400">
            {data?.standing.detail || 'Sign in with a member account to view your live pass.'}
          </p>

          {data?.activeCheckin ? (
            <div className="mt-5 space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-200">
                <Clock className="h-3.5 w-3.5" />
                Checked in {formatManilaTime(data.activeCheckin.checked_in_at)} · Expires{' '}
                {formatManilaTime(data.activeCheckin.expires_at)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={data.activeCheckin.extended_once}
                  isPending={busyAction === 'extend'}
                  onPress={() => void handleSessionAction('extend')}
                >
                  <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                  {data.activeCheckin.extended_once ? 'Extended' : '+60 Min'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  isPending={busyAction === 'checkout'}
                  onPress={() => void handleSessionAction('checkout')}
                >
                  <LogOut className="mr-1.5 h-3.5 w-3.5" />
                  Check Out
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-5">
              <Link to="/member/scan" className="block w-full">
                <Button variant="primary" className="w-full">
                  <QrCode className="mr-2 h-4 w-4" />
                  Scan Entrance QR to Check In
                </Button>
              </Link>
            </div>
          )}

          {notice && (
            <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-xs text-emerald-200">
              {notice}
            </p>
          )}
        </div>

        <PushOptInBanner />

        {/* GCash / Payment Proof Submission */}
        <div className="rounded-2xl border border-white/10 bg-[#121720] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Renew or Submit GCash Proof</h2>
              <p className="text-xs text-slate-400">
                {data?.pendingPayment
                  ? `Pending ref: ${data.pendingPayment.raw_ref || 'Cash'} (${formatPhp(
                      Number(data.pendingPayment.amount_php)
                    )})`
                  : data?.gym.gcashNumber
                    ? `GCash: ${data.gym.gcashNumber}`
                    : 'Submit your payment reference to pause reminders.'}
              </p>
            </div>
            <Button size="sm" variant="primary" onPress={() => setProofOpen(true)}>
              <Receipt className="mr-1.5 h-3.5 w-3.5" />
              Submit Ref
            </Button>
          </div>
        </div>

        {data?.recentPings && data.recentPings.length > 0 && (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Bell className="h-3.5 w-3.5" />
              Recent Reminder
            </div>
            {data.recentPings.map((ping) => (
              <p key={ping.id} className="text-xs leading-relaxed text-amber-100/90">
                {ping.message}
              </p>
            ))}
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500/70" />
          Only staff/owner can see your payment standing.
        </p>
      </div>

      <PaymentProofModal
        isOpen={proofOpen}
        onClose={() => setProofOpen(false)}
        onSubmitted={() => {
          setNotice('Payment proof submitted! Your standing is now Pending Verification.')
          void qc.invalidateQueries({ queryKey: ['member-live-pass'] })
        }}
        defaultAmountPhp={data?.membership.monthlyAmountPhp ?? 650}
        gcashAccountName={data?.gym.gcashAccountName}
        gcashNumber={data?.gym.gcashNumber}
      />
    </AppShell>
  )
}
