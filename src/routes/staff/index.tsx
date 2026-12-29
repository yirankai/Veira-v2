import { useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import {
  Activity,
  QrCode,
  RefreshCw,
  UserCheck,
} from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { FloorMemberCard } from '@/features/floor/FloorMemberCard'
import { WorkoutFocusPanel } from '@/features/floor/WorkoutFocusPanel'
import { PriorityDeck } from '@/features/floor/PriorityDeck'
import {
  getLiveFloorFn,
  pingMemberFn,
  type LiveFloorMember,
} from '@/features/floor/floor.functions'
import { extendOrCheckoutFn } from '@/features/checkin/checkin.functions'
import { type FloorStanding, type WorkoutFocus } from '@/lib/standing'
import { useRealtimeFloorSync } from '@/lib/useRealtimeFloor'

type StandingFilter = 'all' | FloorStanding

export const Route = createFileRoute('/staff/')({
  component: StaffLiveFloorPage,
})

function StaffLiveFloorPage() {
  useRealtimeFloorSync()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [selectedFocus, setSelectedFocus] = useState<WorkoutFocus | null>(null)
  const [standingFilter, setStandingFilter] = useState<StandingFilter>('all')
  const [pingingId, setPingingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const floorQuery = useQuery({
    queryKey: ['live-floor'],
    queryFn: () => getLiveFloorFn(),
    refetchInterval: 20_000,
  })

  const members = floorQuery.data?.floor ?? []
  const counts = {
    all: members.length,
    overdue: members.filter((m) => m.standing === 'overdue').length,
    grace: members.filter((m) => m.standing === 'grace').length,
    pending: members.filter((m) => m.standing === 'pending_verification').length,
    paid: members.filter((m) => m.standing === 'paid').length,
  }

  const filteredMembers = members.filter((m) => {
    if (standingFilter !== 'all' && m.standing !== standingFilter) return false
    if (selectedFocus && m.workout_focus !== selectedFocus) return false
    return true
  })

  const handleToggleFocus = (focus: WorkoutFocus) => {
    setSelectedFocus((prev) => (prev === focus ? null : focus))
  }

  const handlePing = async (member: LiveFloorMember) => {
    setPingingId(member.checkin_id)
    setError(null)
    setNotice(null)
    try {
      await pingMemberFn({ data: { checkinId: member.checkin_id } })
      setNotice(`Sent polite GCash reminder to ${member.nickname || member.full_name}.`)
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send ping.')
    } finally {
      setPingingId(null)
    }
  }

  const handleRemove = async (member: LiveFloorMember) => {
    setError(null)
    setNotice(null)
    try {
      await extendOrCheckoutFn({
        data: { checkinId: member.checkin_id, action: 'checkout' },
      })
      setNotice(`Removed ${member.nickname || member.full_name} from the live floor.`)
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.')
    }
  }

  const handleLogCash = (member: LiveFloorMember) => {
    navigate({
      to: '/staff/cash',
      search: { membershipId: member.membership_id },
    })
  }

  const chips: Array<{ key: StandingFilter; label: string; count: number }> = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'overdue', label: 'Overdue', count: counts.overdue },
    { key: 'grace', label: 'Ext.', count: counts.grace },
    { key: 'pending_verification', label: 'Pending', count: counts.pending },
    { key: 'paid', label: 'Paid', count: counts.paid },
  ]

  return (
    <AppShell
      role="staff"
      gymName={floorQuery.data?.gymName}
      gymSlug={floorQuery.data?.gymSlug}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="fc-display flex items-center gap-2 text-2xl tracking-tight">
              <Activity className="h-5 w-5" style={{ color: 'var(--heat-62)' }} />
              Floor
            </h1>
            <p className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              Sorted Overdue → Extension → Pending → Paid.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/staff/checkin">
              <Button size="sm" variant="secondary">
                <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                Manual In
              </Button>
            </Link>

            <Link
              to="/desk/$gymSlug/qr"
              params={{ gymSlug: floorQuery.data?.gymSlug || 'my-gym' }}
            >
              <Button size="sm" variant="primary">
                <QrCode className="mr-1.5 h-3.5 w-3.5" />
                Entrance QR
              </Button>
            </Link>
          </div>
        </div>

        {/* Matte Inside Hero Card */}
        <div className="fc-card flex flex-wrap items-center justify-between gap-5 p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 border-white/10">
              <span className="fc-display text-2xl leading-none tabular-nums">
                {counts.all}
              </span>
              <span className="mt-1 text-[9px] font-semibold tracking-[0.14em] uppercase" style={{ color: 'var(--fc-ink-faint)' }}>
                Inside
              </span>
            </div>
            <div>
              <p className="text-xs font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
                Live floor standing
              </p>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
                Clears automatically at midnight (Asia/Manila)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-5 sm:gap-7">
            <div>
              <p className="fc-display text-xl tabular-nums" style={{ color: 'var(--fc-overdue)' }}>
                {counts.overdue}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>Overdue</p>
            </div>
            <div>
              <p className="fc-display text-xl tabular-nums" style={{ color: 'var(--fc-grace)' }}>
                {counts.grace}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>Extension</p>
            </div>
            <div>
              <p className="fc-display text-xl tabular-nums" style={{ color: 'var(--fc-ink)' }}>
                {counts.paid}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>Paid</p>
            </div>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Opt-in Workout Focus · Live (replaces 3D floor map) */}
        <WorkoutFocusPanel
          members={members}
          selectedFocus={selectedFocus}
          onToggleFocus={handleToggleFocus}
        />

        {/* Swipeable Priority Deck */}
        <PriorityDeck
          members={members}
          pingingId={pingingId}
          onPing={handlePing}
          onLogCash={handleLogCash}
          onRemove={handleRemove}
        />

        {/* Standing Filter Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => {
            const active = standingFilter === c.key
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setStandingFilter(c.key)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  active
                    ? 'border-white bg-white text-[#0d0f12]'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                {c.label} {c.count}
              </button>
            )
          })}
          {selectedFocus && (
            <button
              type="button"
              onClick={() => setSelectedFocus(null)}
              className="rounded-full border border-[#ff6b1a]/40 bg-[#ff6b1a]/10 px-3 py-1.5 text-[11px] font-medium text-[#ff942b]"
            >
              Clear focus filter
            </button>
          )}
        </div>

        {floorQuery.isLoading ? (
          <div className="fc-card flex items-center justify-center gap-2 p-12 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
            <RefreshCw className="h-4 w-4 animate-spin" />
            Loading live floor...
          </div>
        ) : filteredMembers.length > 0 ? (
          <div className="space-y-3">
            {filteredMembers.map((member) => (
              <FloorMemberCard
                key={member.checkin_id}
                member={member}
                isPinging={pingingId === member.checkin_id}
                onPing={handlePing}
                onLogCash={handleLogCash}
                onRemove={handleRemove}
              />
            ))}
          </div>
        ) : (
          <div className="fc-card p-10 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
            {floorQuery.isError
              ? 'Connect Supabase to load live floor visits.'
              : members.length > 0
                ? 'No members match the selected filter.'
                : 'Nobody is currently checked in on the floor.'}
          </div>
        )}
      </div>
    </AppShell>
  )
}
