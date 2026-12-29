import { Button } from '@heroui/react'
import { Banknote, Bell, Check, UserMinus } from 'lucide-react'
import { LivePassBadge } from '@/components/LivePassBadge'
import { formatPhp } from '@/lib/standing'
import type { LiveFloorMember } from './floor.functions'

interface PriorityDeckProps {
  members: LiveFloorMember[]
  pingingId: string | null
  onPing: (member: LiveFloorMember) => void
  onLogCash: (member: LiveFloorMember) => void
  onRemove: (member: LiveFloorMember) => void
}

export function PriorityDeck({
  members,
  pingingId,
  onPing,
  onLogCash,
  onRemove,
}: PriorityDeckProps) {
  const actionItems = members.filter(
    (m) => m.standing === 'overdue' || m.standing === 'grace' || m.standing === 'pending_verification'
  )

  if (actionItems.length === 0) {
    return (
      <div className="fc-card flex items-center gap-2.5 px-4 py-3 text-xs">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" />
        <span className="font-medium" style={{ color: 'var(--fc-ink-soft)' }}>
          Priority Deck clear — no pending desk actions.
        </span>
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[11px] font-semibold tracking-[0.12em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
          Priority Deck · {actionItems.length}
        </p>
        <span className="text-[10px]" style={{ color: 'var(--fc-ink-faint)' }}>
          Swipe for desk actions
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {actionItems.map((m) => {
          const canPing =
            (m.standing === 'overdue' || m.standing === 'grace') && !m.ping_sent_this_visit
          return (
            <div
              key={m.checkin_id}
              className="fc-card min-w-[260px] max-w-[280px] shrink-0 space-y-3 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {m.nickname || m.full_name}
                  </p>
                  <p className="text-[11px] tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
                    {m.member_code} · {formatPhp(m.monthly_amount_php)}/mo
                  </p>
                </div>
                <LivePassBadge standing={m.standing} daysPastDue={m.days_past_due} />
              </div>

              <div className="flex items-center gap-2">
                {m.standing === 'overdue' || m.standing === 'grace' ? (
                  <Button
                    size="sm"
                    variant={canPing ? 'primary' : 'secondary'}
                    isDisabled={!canPing}
                    isPending={pingingId === m.checkin_id}
                    onPress={() => onPing(m)}
                  >
                    {m.ping_sent_this_visit ? (
                      <>
                        <Check className="mr-1 h-3.5 w-3.5" />
                        Pinged
                      </>
                    ) : (
                      <>
                        <Bell className="mr-1 h-3.5 w-3.5" />
                        Ping
                      </>
                    )}
                  </Button>
                ) : null}
                <Button size="sm" variant="secondary" onPress={() => onLogCash(m)}>
                  <Banknote className="mr-1 h-3.5 w-3.5" />
                  Cash
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => onRemove(m)}
                  aria-label={`Check out ${m.full_name}`}
                >
                  <UserMinus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
