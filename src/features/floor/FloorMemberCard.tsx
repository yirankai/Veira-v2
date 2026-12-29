import { Button } from '@heroui/react'
import { Banknote, Bell, Check, Clock, UserMinus } from 'lucide-react'
import { LivePassBadge } from '@/components/LivePassBadge'
import { formatManilaTime, formatPhp, WORKOUT_FOCUS_OPTIONS } from '@/lib/standing'
import type { LiveFloorMember } from './floor.functions'

interface FloorMemberCardProps {
  member: LiveFloorMember
  isPinging?: boolean
  onPing: (member: LiveFloorMember) => void
  onLogCash: (member: LiveFloorMember) => void
  onRemove: (member: LiveFloorMember) => void
}

export function FloorMemberCard({
  member,
  isPinging = false,
  onPing,
  onLogCash,
  onRemove,
}: FloorMemberCardProps) {
  const canPing =
    (member.standing === 'overdue' || member.standing === 'grace') &&
    !member.ping_sent_this_visit

  const borderTone =
    member.standing === 'overdue'
      ? 'border-red-500/35 bg-red-500/[0.04]'
      : member.standing === 'grace'
        ? 'border-amber-500/30 bg-amber-500/[0.03]'
        : member.standing === 'pending_verification'
          ? 'border-yellow-400/30 bg-yellow-400/[0.04]'
          : 'fc-card'

  return (
    <div className={`fc-glass-standing rounded-2xl border p-4 transition-colors ${borderTone}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-white">
              {member.nickname || member.full_name}
            </span>
            {member.nickname && (
              <span className="text-xs text-slate-400">{member.full_name}</span>
            )}
            <LivePassBadge
              standing={member.standing}
              daysPastDue={member.days_past_due}
            />
            {member.workout_focus && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                {WORKOUT_FOCUS_OPTIONS.find((o) => o.id === member.workout_focus)?.label ??
                  member.workout_focus}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="font-mono">{member.member_code}</span>
            <span>{formatPhp(member.monthly_amount_php)}/mo</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              In {formatManilaTime(member.checked_in_at)} · Exp {formatManilaTime(member.expires_at)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {member.standing === 'overdue' || member.standing === 'grace' ? (
            <Button
              size="sm"
              variant={canPing ? 'primary' : 'secondary'}
              isDisabled={!canPing}
              isPending={isPinging}
              onPress={() => onPing(member)}
            >
              {member.ping_sent_this_visit ? (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5" />
                  Pinged
                </>
              ) : (
                <>
                  <Bell className="mr-1.5 h-3.5 w-3.5" />
                  Ping to Pay
                </>
              )}
            </Button>
          ) : null}

          <Button size="sm" variant="secondary" onPress={() => onLogCash(member)}>
            <Banknote className="mr-1.5 h-3.5 w-3.5" />
            Log Cash
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onPress={() => onRemove(member)}
            aria-label={`Remove ${member.full_name} from floor`}
          >
            <UserMinus className="h-3.5 w-3.5 text-slate-400" />
          </Button>
        </div>
      </div>
    </div>
  )
}
