import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AppShell } from '@/components/AppShell'
import { LivePassBadge, ManilaLiveClock } from '@/components/LivePassBadge'
import { PaymentProofModal } from '@/features/payments/PaymentProofModal'
import {
  extendOrCheckoutFn,
  getMyLivePassFn,
} from '@/features/checkin/checkin.functions'
import { savePushSubscriptionFn } from '@/features/push/push.functions'
import { formatManilaTime, formatPhp, type FloorStanding } from '@/lib/standing'

export const Route = createFileRoute('/member/')({
  component: MemberLivePassPage,
})

const STANDING_HEX: Record<FloorStanding, string> = {
  paid: '#34D399',
  grace: '#FF942B',
  pending_verification: '#FACC15',
  overdue: '#F04438',
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const out = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i++) {
    out[i] = rawData.charCodeAt(i)
  }
  return out
}

function getInitials(name?: string | null): string {
  if (!name) return '—'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '—'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function MemberLivePassPage() {
  const qc = useQueryClient()
  const [proofOpen, setProofOpen] = useState(false)
  const [busyAction, setBusyAction] = useState<'extend' | 'checkout' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [copiedGcash, setCopiedGcash] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushNote, setPushNote] = useState<string | null>(null)

  const passQuery = useQuery({
    queryKey: ['member-live-pass'],
    queryFn: () => getMyLivePassFn(),
    refetchInterval: 30_000,
  })

  const data = passQuery.data
  const standing: FloorStanding = data?.standing.standing ?? 'paid'
  const hasPass = Boolean(data?.profile?.full_name || data?.membership?.memberCode)
  const arcColor = hasPass ? STANDING_HEX[standing] : '#6B7280'
  const gcashNumber = data?.gym.gcashNumber || ''

  useEffect(() => {
    if (typeof window === 'undefined') return
    if ('Notification' in window) {
      setPushEnabled(Notification.permission === 'granted')
    }
  }, [])

  const handleCopyGcash = async () => {
    if (!gcashNumber) return
    try {
      await navigator.clipboard.writeText(gcashNumber)
      setCopiedGcash(true)
      window.setTimeout(() => setCopiedGcash(false), 1800)
    } catch {
      setNotice(`GCash: ${gcashNumber}`)
    }
  }

  const handleTogglePush = async () => {
    if (pushBusy || typeof window === 'undefined') return
    setPushNote(null)

    const ua = window.navigator.userAgent
    const isIos = /iPad|iPhone|iPod/.test(ua)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)

    if (isIos && !isStandalone) {
      setPushNote('On iPhone: tap Share → Add to Home Screen, then open Veira from there to enable alerts.')
      return
    }

    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
      setPushNote('Push alerts are not supported in this browser. Reminders still appear here.')
      return
    }

    if (pushEnabled) {
      setPushNote('Manage notification permissions in your browser settings.')
      return
    }

    setPushBusy(true)
    try {
      const vapidPublic = import.meta.env.VITE_VAPID_PUBLIC_KEY
      if (!vapidPublic) {
        setPushNote('Push keys are not configured yet.')
        return
      }
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setPushEnabled(false)
        setPushNote('Notifications blocked. Reminders will still appear here.')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublic) as BufferSource,
      })
      const json = sub.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Incomplete push subscription.')
      }
      await savePushSubscriptionFn({
        data: {
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          userAgent: navigator.userAgent,
        },
      })
      setPushEnabled(true)
      setPushNote('Dues reminders enabled on this phone.')
    } catch (err) {
      setPushNote(err instanceof Error ? err.message : 'Unable to enable reminders.')
    } finally {
      setPushBusy(false)
    }
  }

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

  const displayName =
    data?.profile?.full_name || data?.profile?.nickname || 'Member Live Pass'
  const initials = getInitials(data?.profile?.nickname || data?.profile?.full_name)
  const isPending = standing === 'pending_verification'
  const showReminder =
    (standing === 'overdue' || standing === 'grace') ||
    Boolean(data?.recentPings && data.recentPings.length > 0)

  return (
    <AppShell
      role="member"
      gymName={data?.gym.name}
      gymSlug={data?.gym.slug}
      userName={data?.profile?.nickname || data?.profile?.full_name}
    >
      <div className="mx-auto max-w-md space-y-4 pt-1">
        {/* Hero Live Pass Card */}
        <div className="fc-card relative overflow-hidden rounded-[28px] p-5 text-center shadow-[0_24px_60px_-28px_rgba(0,0,0,0.85)]">
          <div
            className="pointer-events-none absolute left-1/2 top-14 h-44 w-44 -translate-x-1/2 rounded-full opacity-[0.22] blur-3xl"
            style={{ background: arcColor }}
          />

          <div
            className="relative mb-3 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            <span className="font-mono">{data?.membership.memberCode || '—'}</span>
            <ManilaLiveClock
              className="font-mono tabular-nums"
              style={{ color: 'var(--fc-ink)' }}
            />
          </div>

          <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
            <svg viewBox="0 0 150 150" className="fc-ring-spin absolute inset-0 h-full w-full">
              <circle
                cx="75"
                cy="75"
                r="65"
                fill="none"
                stroke={arcColor}
                strokeWidth="4.5"
                strokeDasharray="290 120"
                strokeLinecap="round"
                style={{ filter: hasPass ? `drop-shadow(0 0 10px ${arcColor}99)` : 'none' }}
              />
            </svg>
            <div
              className="relative z-10 flex h-[88px] w-[88px] flex-col items-center justify-center rounded-full"
              style={{
                background:
                  'radial-gradient(circle at 30% 22%, rgba(255,255,255,0.16), rgba(0,0,0,0.34) 82%)',
                border: '1px solid var(--fc-edge)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
              }}
            >
              <span className="fc-display text-[22px]">{initials}</span>
              <span
                className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.14em]"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                {data?.activeCheckin ? 'On Floor' : 'Off Floor'}
              </span>
            </div>
          </div>

          <h1 className="fc-display relative mt-3 text-[21px]">{displayName}</h1>

          <div className="relative mt-1.5 flex justify-center">
            <LivePassBadge
              standing={standing}
              daysPastDue={data?.standing.daysPastDue ?? 0}
            />
          </div>

          <div className="fc-lit-rule my-4" />

          <p
            className="relative text-xs tabular-nums"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            {data?.activeCheckin ? (
              <>
                Checked in {formatManilaTime(data.activeCheckin.checked_in_at)} · Clears{' '}
                <span className="font-semibold" style={{ color: 'var(--fc-ink)' }}>
                  {formatManilaTime(data.activeCheckin.expires_at)}
                </span>
              </>
            ) : (
              'Not checked in today'
            )}
          </p>

          <div className="relative mt-3.5">
            {data?.activeCheckin ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={data.activeCheckin.extended_once || busyAction === 'extend'}
                  onClick={() => void handleSessionAction('extend')}
                  className="rounded-full border px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-85 disabled:opacity-50"
                  style={{
                    borderColor: 'var(--fc-rule)',
                    background: 'rgba(255,255,255,0.05)',
                    color: 'var(--fc-ink)',
                  }}
                >
                  {data.activeCheckin.extended_once
                    ? 'Extended'
                    : busyAction === 'extend'
                      ? 'Extending…'
                      : '+60 Min'}
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'checkout'}
                  onClick={() => void handleSessionAction('checkout')}
                  className="rounded-full border px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-85 disabled:opacity-50"
                  style={{
                    borderColor: 'var(--fc-rule)',
                    background: 'rgba(255,255,255,0.05)',
                    color: 'var(--fc-ink)',
                  }}
                >
                  {busyAction === 'checkout' ? 'Checking out…' : 'Check Out'}
                </button>
              </div>
            ) : (
              <Link
                to="/member/scan"
                className="fc-action-btn block w-full py-3 text-center text-xs font-bold"
              >
                Scan Entrance QR to Check In
              </Link>
            )}
          </div>

          {notice && (
            <p
              className="relative mt-3 rounded-xl px-3 py-2 text-xs"
              style={{
                background: 'rgba(255,255,255,0.05)',
                color: 'var(--fc-ink-soft)',
                border: '1px solid var(--fc-rule)',
              }}
            >
              {notice}
            </p>
          )}
        </div>

        {/* Account & GCash Dues Card */}
        <div>
          <p
            className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            Membership &amp; Dues
          </p>
          <div className="fc-card fc-hairline-list overflow-hidden rounded-[24px] text-[13px]">
            <div className="flex items-center justify-between px-4 py-3">
              <span style={{ color: 'var(--fc-ink-soft)' }}>Monthly Plan</span>
              <span className="font-semibold tabular-nums">
                {data?.membership?.monthlyAmountPhp
                  ? `${formatPhp(data.membership.monthlyAmountPhp)} / mo`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span style={{ color: 'var(--fc-ink-soft)' }}>GCash</span>
              <button
                type="button"
                onClick={() => void handleCopyGcash()}
                className="flex items-center gap-2 font-mono text-[12px] font-semibold"
              >
                <span>{gcashNumber || 'Not set'}</span>
                <span
                  className="rounded-full px-2 py-0.5 font-sans text-[10px] font-semibold"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid var(--fc-rule)',
                  }}
                >
                  {copiedGcash ? 'Copied' : 'Copy'}
                </span>
              </button>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span style={{ color: 'var(--fc-ink-soft)' }}>Bound Phone</span>
              <span className="text-[12px] font-medium" style={{ color: 'var(--fc-paid)' }}>
                Verified
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span style={{ color: 'var(--fc-ink-soft)' }}>Dues Reminders</span>
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleTogglePush()}
                className="relative h-6 w-11 rounded-full transition-colors disabled:opacity-60"
                style={{
                  background: pushEnabled ? '#FF540D' : 'rgba(255,255,255,0.16)',
                }}
                aria-label="Toggle dues reminders"
              >
                <span
                  className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform"
                  style={{
                    transform: pushEnabled ? 'translateX(20px)' : 'translateX(0px)',
                  }}
                />
              </button>
            </div>
          </div>
          {pushNote && (
            <p className="mt-2 px-1 text-[11px] leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
              {pushNote}
            </p>
          )}
        </div>

        {/* Full-width Submit GCash Reference CTA */}
        <button
          type="button"
          disabled={isPending}
          onClick={() => setProofOpen(true)}
          className="fc-action-btn w-full py-3.5 text-sm font-bold disabled:opacity-60"
        >
          {isPending ? 'Proof Submitted · Awaiting Check' : 'Submit GCash Reference'}
        </button>

        {/* Polite Reminder Banner */}
        {showReminder && (
          <div
            className="fc-card rounded-[22px] p-4"
            style={{ borderLeft: '3px solid #FF942B' }}
          >
            <p
              className="text-[10px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: '#FF942B' }}
            >
              From Front Desk
            </p>
            {data?.recentPings && data.recentPings.length > 0 ? (
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                {data.recentPings[0].message}
              </p>
            ) : (
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                Friendly reminder — your monthly dues are past due. Send via GCash (
                <span className="font-mono" style={{ color: 'var(--fc-ink)' }}>
                  {gcashNumber || 'Not set'}
                </span>
                ) and submit your ref above to pause reminders. Salamat!
              </p>
            )}
          </div>
        )}

        {/* Privacy-Minimized Personal History */}
        <div>
          <p
            className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            Your Recent Visits
          </p>
          <div className="fc-card fc-hairline-list overflow-hidden rounded-[24px] text-[13px]">
            {data?.activeCheckin ? (
              <div className="flex items-center justify-between px-4 py-3">
                <span className="font-medium">Today · Live Session</span>
                <span
                  className="font-mono text-[11px] tabular-nums"
                  style={{ color: 'var(--fc-ink-soft)' }}
                >
                  {formatManilaTime(data.activeCheckin.checked_in_at)}
                </span>
              </div>
            ) : (
              <div
                className="px-4 py-5 text-center text-xs"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                No visits recorded yet.
              </div>
            )}
          </div>
        </div>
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
