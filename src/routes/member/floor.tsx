import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { ManilaLiveClock } from '@/components/LivePassBadge'
import { getMemberFloorPulseFn } from '@/features/floor/floor.functions'
import { WORKOUT_FOCUS_OPTIONS } from '@/lib/standing'

export const Route = createFileRoute('/member/floor')({
  component: MemberFloorPulsePage,
})

const CROWD_META = {
  quiet: {
    label: 'Quiet',
    hint: 'Racks & benches open',
    color: '#34D399',
    bg: 'rgba(52, 211, 153, 0.14)',
    border: 'rgba(52, 211, 153, 0.35)',
  },
  moderate: {
    label: 'Moderate',
    hint: 'Steady gym traffic',
    color: '#FF942B',
    bg: 'rgba(255, 148, 43, 0.14)',
    border: 'rgba(255, 148, 43, 0.35)',
  },
  busy: {
    label: 'Busy',
    hint: 'Peak hour — expect sharing',
    color: '#F04438',
    bg: 'rgba(240, 68, 56, 0.14)',
    border: 'rgba(240, 68, 56, 0.35)',
  },
} as const

function MemberFloorPulsePage() {
  const pulseQuery = useQuery({
    queryKey: ['member-floor-pulse'],
    queryFn: () => getMemberFloorPulseFn(),
    refetchInterval: 30_000,
  })

  const d = pulseQuery.data
  const insideNow = d?.insideNow ?? 0
  const crowdLevel = d?.crowdLevel ?? 'quiet'
  const meta = CROWD_META[crowdLevel]
  const taggedTotal = d?.taggedTotal ?? 0
  const crowdPct = Math.min(100, Math.round((insideNow / 20) * 100))

  return (
    <AppShell role="member" gymName={d?.gymName} gymSlug={d?.gymSlug}>
      <div className="mx-auto max-w-md space-y-4 pt-1">
        {d && d.hasGym === false && (
          <div className="fc-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
            <span style={{ color: 'var(--fc-ink-soft)' }}>
              Not in a gym yet.
            </span>
            <Link
              to="/member"
              className="font-semibold underline underline-offset-2"
              style={{ color: 'var(--heat-80)' }}
            >
              Join with code
            </Link>
          </div>
        )}
        {/* Hero Crowd Pulse Card */}
        <div className="fc-card relative overflow-hidden rounded-2xl p-5">

          <div
            className="relative flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            <span>Floor Pulse · Live</span>
            <ManilaLiveClock className="font-mono tabular-nums" style={{ color: 'var(--fc-ink)' }} />
          </div>

          <div className="relative mt-4 flex items-end justify-between gap-3">
            <div>
              <p className="fc-display text-[48px] leading-none tabular-nums">
                {pulseQuery.isLoading ? '—' : insideNow}
              </p>
              <p className="mt-1.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                {insideNow === 1 ? 'person' : 'people'} inside right now
              </p>
            </div>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{
                color: meta.color,
                background: meta.bg,
                border: `1px solid ${meta.border}`,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: meta.color }}
              />
              {meta.label}
            </span>
          </div>

          {/* Crowd Level Meter */}
          <div className="relative mt-4 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${insideNow > 0 ? Math.max(8, crowdPct) : 0}%`,
                background: meta.color,
              }}
            />
          </div>
          <p className="relative mt-2 text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
            {meta.hint}
          </p>

          <div className="fc-lit-rule my-4" />

          <div className="relative flex items-center justify-between text-xs">
            <span style={{ color: 'var(--fc-ink-soft)' }}>Check-ins today</span>
            <span className="font-semibold tabular-nums">
              {pulseQuery.isLoading ? '—' : d?.todayTotal ?? 0}
            </span>
          </div>
        </div>

        {/* Workout Focus · Live (Anonymous Aggregates) */}
        <div className="fc-card rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.12em]"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                Workout Focus · Live
              </p>
              <p
                className="mt-1 text-xs font-medium tabular-nums"
                style={{ color: 'var(--fc-ink-faint)' }}
              >
                {taggedTotal} opted in
              </p>
            </div>
            <span
              className="text-[10px] font-semibold uppercase tracking-[0.1em]"
              style={{ color: 'var(--fc-ink-faint)' }}
            >
              Anonymous
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {WORKOUT_FOCUS_OPTIONS.map((opt) => {
              const count = d?.focusCounts[opt.id] ?? 0
              const pct = taggedTotal > 0 ? Math.round((count / taggedTotal) * 100) : 0

              return (
                <div
                  key={opt.id}
                  className="rounded-2xl border p-3.5 text-left"
                  style={{
                    borderColor: 'var(--fc-rule)',
                    background: 'rgba(255,255,255,0.02)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{opt.label}</span>
                    <span className="text-base font-bold tabular-nums">{count}</span>
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
                    {opt.hint}
                  </p>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        background: 'rgba(255, 107, 26, 0.85)',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <Link
          to="/member/scan"
          className="fc-action-btn block w-full py-3.5 text-center text-sm font-bold"
        >
          Scan Entrance QR to Check In
        </Link>

        <p
          className="flex items-center justify-center gap-1.5 text-center text-[11px]"
          style={{ color: 'var(--fc-ink-faint)' }}
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--heat-80)' }} />
          Counts only · Names, photos, and dues are never shown
        </p>
      </div>
    </AppShell>
  )
}
