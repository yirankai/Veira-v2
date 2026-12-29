import { useEffect, useState, type CSSProperties } from 'react'
import {
  MANILA_TZ,
  STANDING_BADGE_CLASSES,
  formatOverdueShort,
  type FloorStanding,
} from '@/lib/standing'

interface LivePassBadgeProps {
  standing: FloorStanding
  daysPastDue: number
  showDays?: boolean
}

export function LivePassBadge({
  standing,
  daysPastDue,
  showDays = true,
}: LivePassBadgeProps) {
  const label =
    standing === 'paid'
      ? 'Paid'
      : standing === 'grace'
        ? showDays
          ? `Extension · ${formatOverdueShort(daysPastDue)}`
          : 'Extension'
        : standing === 'pending_verification'
          ? 'Pending Check'
          : showDays
            ? daysPastDue >= 999
              ? 'Unpaid'
              : `Overdue · ${daysPastDue}d`
            : 'Overdue'

  return (
    <span
      className={`fc-glass-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums ${STANDING_BADGE_CLASSES[standing]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current shadow-[0_0_6px_currentColor]" />
      {label}
    </span>
  )
}

export function ManilaLiveClock({
  className = '',
  style,
}: {
  className?: string
  style?: CSSProperties
}) {
  const [timeText, setTimeText] = useState('')

  useEffect(() => {
    const update = () => {
      setTimeText(
        new Intl.DateTimeFormat('en-PH', {
          timeZone: MANILA_TZ,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).format(new Date())
      )
    }
    update()
    const id = window.setInterval(update, 1000)
    return () => window.clearInterval(id)
  }, [])

  return (
    <span className={`tabular-nums ${className}`} style={style}>
      {timeText || '--:--:-- --'}
    </span>
  )
}
