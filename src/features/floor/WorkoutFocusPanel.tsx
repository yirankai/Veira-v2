import { WORKOUT_FOCUS_OPTIONS, type WorkoutFocus } from '@/lib/standing'
import type { LiveFloorMember } from './floor.functions'

interface WorkoutFocusPanelProps {
  members: LiveFloorMember[]
  selectedFocus: WorkoutFocus | null
  onToggleFocus: (focus: WorkoutFocus) => void
}

export function WorkoutFocusPanel({
  members,
  selectedFocus,
  onToggleFocus,
}: WorkoutFocusPanelProps) {
  const counts: Record<WorkoutFocus, number> = {
    upper: 0,
    lower: 0,
    cardio: 0,
    full_body: 0,
  }
  let taggedTotal = 0
  for (const m of members) {
    if (m.workout_focus && m.workout_focus in counts) {
      counts[m.workout_focus] += 1
      taggedTotal += 1
    }
  }

  return (
    <div className="fc-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.12em] uppercase" style={{ color: 'var(--fc-ink-soft)' }}>
            Workout Focus · Live
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums" style={{ color: 'var(--fc-ink-faint)' }}>
            {taggedTotal} tagged
          </p>
        </div>
        <span className="text-[10px] font-semibold tracking-[0.1em] uppercase" style={{ color: 'var(--fc-ink-faint)' }}>
          Opt-in
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {WORKOUT_FOCUS_OPTIONS.map((opt) => {
          const count = counts[opt.id]
          const isActive = selectedFocus === opt.id
          const pct = taggedTotal > 0 ? Math.round((count / taggedTotal) * 100) : 0

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onToggleFocus(opt.id)}
              className={`rounded-2xl border p-3.5 text-left transition-colors ${
                isActive
                  ? 'border-[#ff6b1a]/70 bg-[#ff6b1a]/10'
                  : 'border-white/10 bg-white/[0.02] hover:border-white/20'
              }`}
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
                    background: isActive ? '#ff6b1a' : 'rgba(255, 107, 26, 0.72)',
                  }}
                />
              </div>
            </button>
          )
        })}
      </div>

      <p className="text-center text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
        Members optionally pick a focus at check-in · Tap a tile to filter
      </p>
    </div>
  )
}
