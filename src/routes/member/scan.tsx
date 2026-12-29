import { useState } from 'react'
import { createFileRoute, useNavigate, Link } from '@tanstack/react-router'
import { ArrowLeft, CheckCircle2, KeyRound, ShieldAlert } from 'lucide-react'
import { Button } from '@heroui/react'
import { AppShell } from '@/components/AppShell'
import { QrScannerCard } from '@/features/checkin/QrScannerCard'
import { scanCheckInFn } from '@/features/checkin/checkin.functions'
import { getOrCreateDeviceToken } from '@/lib/device-token'
import { WORKOUT_FOCUS_OPTIONS, type WorkoutFocus } from '@/lib/standing'

export const Route = createFileRoute('/member/scan')({
  component: MemberScanPage,
})

function MemberScanPage() {
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [pendingToken, setPendingToken] = useState<string | null>(null)
  const [dailyPin, setDailyPin] = useState('')
  const [workoutFocus, setWorkoutFocus] = useState<WorkoutFocus | null>(null)
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; message: string } | null>(null)

  const submitCheckIn = async (rawToken: string, pin?: string) => {
    setSubmitting(true)
    setStatus(null)
    try {
      const deviceToken = await getOrCreateDeviceToken()
      const res = await scanCheckInFn({
        data: {
          qrToken: rawToken,
          dailyPin: pin || undefined,
          deviceToken,
          clientEventId: crypto.randomUUID(),
          workoutFocus: workoutFocus ?? undefined,
        },
      })
      setPendingToken(null)
      setDailyPin('')
      setWorkoutFocus(null)
      setStatus({
        type: 'ok',
        message: `Checked in! Standing: ${res.standing.label}. Opening your Live Pass...`,
      })
      window.setTimeout(() => {
        navigate({ to: '/member' })
      }, 900)
    } catch (err) {
      setStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to complete check-in.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleScan = (rawToken: string) => {
    const trimmed = rawToken.trim()
    setStatus(null)
    if (trimmed.startsWith('p1.')) {
      setPendingToken(trimmed)
      setDailyPin('')
      return
    }
    void submitCheckIn(trimmed)
  }

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pendingToken) return
    const cleaned = dailyPin.replace(/\D/g, '').slice(0, 4)
    if (cleaned.length !== 4) {
      setStatus({ type: 'error', message: 'Enter all 4 digits posted at the front desk.' })
      return
    }
    void submitCheckIn(pendingToken, cleaned)
  }

  return (
    <AppShell role="member">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Scan Entrance QR</h1>
            <p className="text-xs text-slate-400">
              {pendingToken
                ? 'Enter today’s 4-digit PIN from the counter whiteboard.'
                : 'Point at the printed entrance QR sticker at the desk.'}
            </p>
          </div>
          <Link to="/member">
            <Button size="sm" variant="secondary">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back
            </Button>
          </Link>
        </div>

        {pendingToken ? (
          <form
            onSubmit={handlePinSubmit}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#121720] p-5"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-orange-300">
              <KeyRound className="h-4 w-4" />
              <span>Entrance sticker verified — enter today&apos;s PIN</span>
            </div>

            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              autoFocus
              value={dailyPin}
              onChange={(e) => setDailyPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="0000"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-center font-mono text-3xl font-bold tracking-[0.45em] text-white placeholder:text-slate-600 focus:border-orange-400 focus:outline-none"
            />

            <div className="space-y-2">
              <p className="text-[11px] font-medium text-slate-400">
                Workout focus <span className="text-slate-500">(optional)</span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                {WORKOUT_FOCUS_OPTIONS.map((opt) => {
                  const active = workoutFocus === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWorkoutFocus(active ? null : opt.id)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'border-[#ff6b1a] bg-[#ff6b1a]/15 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="font-semibold">{opt.label}</div>
                      <div className="text-[10px] text-slate-400">{opt.hint}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="secondary"
                onPress={() => {
                  setPendingToken(null)
                  setDailyPin('')
                  setStatus(null)
                }}
              >
                Rescan
              </Button>
              <Button
                type="submit"
                variant="primary"
                isDisabled={submitting || dailyPin.length !== 4}
              >
                {submitting ? 'Checking In...' : 'Check In'}
              </Button>
            </div>
          </form>
        ) : (
          <QrScannerCard onScan={handleScan} disabled={submitting} />
        )}

        {status && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              status.type === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                : 'border-red-500/35 bg-red-500/15 text-red-200'
            }`}
          >
            {status.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{status.message}</span>
          </div>
        )}

        <p className="text-center text-[11px] text-slate-500">
          Check-ins clear automatically at midnight (Asia/Manila).
        </p>
      </div>
    </AppShell>
  )
}
