import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import {
  Activity,
  AlertTriangle,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { getOwnerSummaryFn } from '@/features/members/members.functions'
import { formatManilaTime, formatPhp, getOwnerGreeting } from '@/lib/standing'
import { useRealtimeFloorSync } from '@/lib/useRealtimeFloor'

const AUDIT_LABELS: Record<string, string> = {
  'checkin.qr': 'QR check-in',
  'checkin.staff_manual': 'Checked in',
  'checkin.offline_sync': 'Synced check-in',
  'checkin.staff_removed': 'Removed from floor',
  'ping.sent': 'Ping sent',
  'payment.submitted': 'Payment submitted',
  'payment.cash_logged': 'Cash logged',
  'payment.verified': 'Payment verified',
  'payment.rejected': 'Payment rejected',
  'member.updated': 'Member updated',
  'device.reset_approved': 'Device reset approved',
  'gym.settings_updated': 'Settings updated',
}

const TARGET_LABELS: Record<string, string> = {
  gym_memberships: 'Member',
  payment_records: 'Payment',
  floor_checkins: 'Floor visit',
  gyms: 'Gym',
  profiles: 'Account',
}

const OWNER_NAME_KEY = 'veira_owner_name_v1'

function formatAuditAction(action: string): string {
  if (AUDIT_LABELS[action]) return AUDIT_LABELS[action]
  return action
    .replace(/[._]/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
}

function formatAuditTarget(targetType: string | null | undefined): string {
  if (!targetType) return ''
  return TARGET_LABELS[targetType] ?? targetType.replace(/_/g, ' ')
}

export const Route = createFileRoute('/owner/')({
  component: OwnerSummaryPage,
})

function OwnerSummaryPage() {
  useRealtimeFloorSync()
  const [ownerName, setOwnerName] = useState('Owner')
  const [greeting, setGreeting] = useState(() => getOwnerGreeting('Owner'))

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(OWNER_NAME_KEY)
      if (saved && saved.trim()) {
        setOwnerName(saved.trim())
        setGreeting(getOwnerGreeting(saved.trim()))
      }
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    setGreeting(getOwnerGreeting(ownerName))
    const timer = window.setInterval(() => {
      setGreeting(getOwnerGreeting(ownerName))
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [ownerName])

  const query = useQuery({
    queryKey: ['owner-summary'],
    queryFn: () => getOwnerSummaryFn(),
    refetchInterval: 30_000,
  })

  const d = query.data
  const dues = d?.monthlyDues ?? { expectedPhp: 0, collectedPhp: 0, pendingPhp: 0, atRiskPhp: 0 }
  const duesDenom = Math.max(dues.collectedPhp + dues.pendingPhp + dues.atRiskPhp, 1)
  const collectedPct = dues.expectedPhp > 0 ? Math.round((dues.collectedPhp / duesDenom) * 100) : 0
  const pendingPct = dues.expectedPhp > 0 ? Math.round((dues.pendingPhp / duesDenom) * 100) : 0
  const atRiskPct = dues.expectedPhp > 0 ? Math.round((dues.atRiskPhp / duesDenom) * 100) : 0

  const weekly = d?.weeklyCheckins ?? []
  const maxWeekly = Math.max(...weekly.map((w) => w.count), 1)
  const weekTotal = weekly.reduce((s, w) => s + w.count, 0)

  const sb = d?.standingBreakdown ?? { paid: 0, pending: 0, grace: 0, overdue: 0 }
  const sbTotal = sb.paid + sb.pending + sb.grace + sb.overdue
  const r = 34
  const c = 2 * Math.PI * r
  const donutSegments =
    sbTotal > 0
      ? [
          { key: 'paid', value: sb.paid, color: '#34d399' },
          { key: 'pending', value: sb.pending, color: '#facc15' },
          { key: 'grace', value: sb.grace, color: '#ff942b' },
          { key: 'overdue', value: sb.overdue, color: '#f04438' },
        ]
      : []

  let runningOffset = 0

  return (
    <AppShell role="owner" gymName={d?.gymName} gymSlug={d?.gymSlug}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="fc-display text-2xl tracking-tight">{greeting}</h1>
            <p className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              {d?.gymName || 'Your Gym'} · {d?.dateManila ? d.dateManila : 'Owner dashboard'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/owner/payments">
              <Button size="sm" variant="primary">
                <Receipt className="mr-1.5 h-3.5 w-3.5" />
                Verify Queue ({d?.pendingCount ?? 0})
              </Button>
            </Link>
            <Link to="/staff">
              <Button size="sm" variant="secondary">
                <Activity className="mr-1.5 h-3.5 w-3.5" />
                Floor
              </Button>
            </Link>
            <Link to="/owner/settings">
              <Button size="sm" variant="ghost">
                <Settings className="mr-1.5 h-3.5 w-3.5" />
                Edit Profile
              </Button>
            </Link>
          </div>
        </div>

        {/* Clean Matte KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="fc-card p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
              <span>Inside Now</span>
              <Users className="h-3.5 w-3.5" style={{ color: 'var(--fc-paid)' }} />
            </div>
            <p className="fc-display mt-2 text-3xl tabular-nums" style={{ color: 'var(--fc-paid)' }}>
              {d?.totalCheckinsToday ?? 0}
            </p>
          </div>

          <div className="fc-card p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
              <span>Pending</span>
              <Receipt className="h-3.5 w-3.5" style={{ color: 'var(--fc-pending-amt)' }} />
            </div>
            <p className="fc-display mt-2 text-3xl tabular-nums" style={{ color: 'var(--fc-pending-amt)' }}>
              {formatPhp(d?.pendingTotalPhp ?? 0)}
            </p>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--fc-pending)' }}>
              {d?.pendingCount ?? 0} awaiting check
            </p>
          </div>

          <div className="fc-card p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
              <span>Registered</span>
              <Users className="h-3.5 w-3.5" style={{ color: 'var(--fc-ink-soft)' }} />
            </div>
            <p className="fc-display mt-2 text-3xl tabular-nums">
              {d?.registeredCount ?? 0}
            </p>
          </div>

          <div className="fc-card p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
              <span>Overdue</span>
              <AlertTriangle className="h-3.5 w-3.5" style={{ color: 'var(--fc-overdue)' }} />
            </div>
            <p className="fc-display mt-2 text-3xl tabular-nums" style={{ color: 'var(--fc-overdue)' }}>
              {sb.overdue}
            </p>
          </div>
        </div>

        {/* Monthly Dues Snapshot */}
        <div className="fc-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.12em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
                Monthly Dues Snapshot
              </p>
              <p className="fc-display mt-1 text-3xl tabular-nums">
                {formatPhp(dues.expectedPhp)}
              </p>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
              {dues.expectedPhp > 0 ? `${collectedPct}% collected` : 'No dues yet'}
            </span>
          </div>

          <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
            {dues.collectedPhp > 0 && (
              <div style={{ width: `${collectedPct}%`, background: '#34d399' }} />
            )}
            {dues.pendingPhp > 0 && (
              <div style={{ width: `${pendingPct}%`, background: '#ff942b' }} />
            )}
            {dues.atRiskPhp > 0 && (
              <div style={{ width: `${atRiskPct}%`, background: '#f04438' }} />
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 text-xs">
            <div>
              <div className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span>Collected</span>
              </div>
              <p className="mt-1 font-semibold tabular-nums">{formatPhp(dues.collectedPhp)}</p>
            </div>
            <div>
              <div className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                <span className="h-2 w-2 rounded-full bg-[#ff942b]" />
                <span>Pending</span>
              </div>
              <p className="mt-1 font-semibold tabular-nums" style={{ color: '#ff942b' }}>
                {formatPhp(dues.pendingPhp)}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                <span className="h-2 w-2 rounded-full bg-[#f04438]" />
                <span>At Risk</span>
              </div>
              <p className="mt-1 font-semibold tabular-nums" style={{ color: '#f04438' }}>
                {formatPhp(dues.atRiskPhp)}
              </p>
            </div>
          </div>
        </div>

        {/* Charts Row: Check-Ins Last 7 Days & Standing Breakdown */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="fc-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-[0.12em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
                Check-Ins · Last 7 Days
              </p>
              <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
                {weekTotal} total
              </span>
            </div>

            <div className="flex items-end justify-between gap-2" style={{ height: '88px' }}>
              {(weekly.length > 0
                ? weekly
                : [
                    { ymd: '1', label: 'M', count: 0 },
                    { ymd: '2', label: 'T', count: 0 },
                    { ymd: '3', label: 'W', count: 0 },
                    { ymd: '4', label: 'T', count: 0 },
                    { ymd: '5', label: 'F', count: 0 },
                    { ymd: '6', label: 'S', count: 0 },
                    { ymd: '7', label: 'Today', count: 0 },
                  ]
              ).map((day, idx, arr) => {
                const isToday = idx === arr.length - 1
                const barH = day.count > 0 ? Math.max(10, Math.round((day.count / maxWeekly) * 62)) : 4
                return (
                  <div key={day.ymd} className="flex flex-1 flex-col items-center justify-end gap-1.5 h-full">
                    <span className="text-[10px] font-medium tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
                      {day.count > 0 ? day.count : ''}
                    </span>
                    <div
                      className="w-full max-w-[26px] rounded-t-md transition-all"
                      style={{
                        height: `${barH}px`,
                        background:
                          day.count === 0
                            ? 'rgba(255,255,255,0.08)'
                            : isToday
                              ? '#ff6b1a'
                              : 'rgba(255,255,255,0.28)',
                      }}
                    />
                    <span
                      className="text-[10px]"
                      style={{ color: isToday ? 'var(--fc-ink)' : 'var(--fc-ink-faint)' }}
                    >
                      {day.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="fc-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-[0.12em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
                Standing Breakdown
              </p>
              <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
                {sbTotal} active
              </span>
            </div>

            <div className="flex items-center gap-6">
              <div className="relative h-24 w-24 shrink-0">
                <svg viewBox="0 0 88 88" className="h-24 w-24 -rotate-90">
                  <circle
                    cx="44"
                    cy="44"
                    r={r}
                    fill="none"
                    stroke="rgba(255,255,255,0.09)"
                    strokeWidth="10"
                  />
                  {donutSegments.map((seg) => {
                    if (seg.value <= 0) return null
                    const len = (seg.value / sbTotal) * c
                    const dashArray = `${len} ${c - len}`
                    const dashOffset = -runningOffset
                    runningOffset += len
                    return (
                      <circle
                        key={seg.key}
                        cx="44"
                        cy="44"
                        r={r}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="10"
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                      />
                    )
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold leading-none tabular-nums">{sbTotal}</span>
                  <span className="text-[9px] uppercase tracking-wider" style={{ color: 'var(--fc-ink-faint)' }}>
                    Total
                  </span>
                </div>
              </div>

              <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Paid
                  </span>
                  <span className="font-semibold tabular-nums">{sb.paid}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                    <span className="h-2 w-2 rounded-full bg-yellow-400" />
                    Pending
                  </span>
                  <span className="font-semibold tabular-nums">{sb.pending}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                    <span className="h-2 w-2 rounded-full bg-[#ff942b]" />
                    Extension
                  </span>
                  <span className="font-semibold tabular-nums">{sb.grace}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--fc-ink-soft)' }}>
                    <span className="h-2 w-2 rounded-full bg-[#f04438]" />
                    Overdue
                  </span>
                  <span className="font-semibold tabular-nums">{sb.overdue}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="fc-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" style={{ color: 'var(--heat-80)' }} />
            <h2 className="text-sm font-semibold">Recent Activity</h2>
          </div>

          {d?.auditLogs && d.auditLogs.length > 0 ? (
            <div className="divide-y" style={{ borderColor: 'var(--fc-rule)' }}>
              {d.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium">{formatAuditAction(log.action)}</span>
                    {log.target_type ? (
                      <span className="ml-2" style={{ color: 'var(--fc-ink-soft)' }}>
                        {formatAuditTarget(log.target_type)}
                      </span>
                    ) : null}
                  </div>
                  <span className="tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
                    {formatManilaTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              {query.isError
                ? 'Connect Supabase to load live audit events.'
                : 'No activity recorded yet.'}
            </p>
          )}
        </div>
      </div>
    </AppShell>
  )
}
