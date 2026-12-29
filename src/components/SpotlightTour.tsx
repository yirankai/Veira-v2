import { useState } from 'react'
import { X } from 'lucide-react'
import type { GymRole } from '@/lib/standing'

interface TourStep {
  title: string
  body: string
  tag: string
}

const STEPS_BY_ROLE: Record<GymRole, TourStep[]> = {
  owner: [
    {
      tag: 'STEP 01 · DASHBOARD',
      title: 'Your Gym, One Screen',
      body: 'Check today’s visits, orange Pending amount, crimson-red Overdue count, and recent plain-English activity right after your greeting.',
    },
    {
      tag: 'STEP 02 · PAYMENTS',
      title: 'One-Queue Verification',
      body: 'Verify GCash or cash proofs from a single queue. Approving updates member standing immediately and clears reminders.',
    },
    {
      tag: 'STEP 03 · LIVE FLOOR',
      title: 'Interactive 3D Floor',
      body: 'Drag to orbit and zoom the live gym model. Tap any beacon to inspect standing, log cash, or send a polite payment nudge.',
    },
    {
      tag: 'STEP 04 · SETTINGS',
      title: 'Custom Gym Profile',
      body: 'Set your Owner Name (for the Good day / Good evening greeting), Gym Name, rates, Extension Days, and GCash payout number.',
    },
  ],
  staff: [
    {
      tag: 'STEP 01 · LIVE FLOOR',
      title: 'Always-On 3D Floor',
      body: 'See everyone checked in today, sorted Overdue → Extension → Pending → Paid. Drag to orbit or tap any beacon for quick actions.',
    },
    {
      tag: 'STEP 02 · DESK QR',
      title: 'Laminated QR + Daily PIN',
      body: 'Print the permanent entrance QR sticker and post today’s 4-digit PIN. Sessions clear automatically at midnight (PHT).',
    },
    {
      tag: 'STEP 03 · CHECK-IN',
      title: 'Offline-Safe Manual Desk',
      body: 'If Wi-Fi drops, manual check-ins queue safely on your device and sync automatically when the connection returns.',
    },
  ],
  member: [
    {
      tag: 'STEP 01 · LIVE PASS',
      title: 'Your Private Live Pass',
      body: 'Your membership pass is tied to your phone with your personal check-in status and history. Other members never see your standing.',
    },
    {
      tag: 'STEP 02 · SCAN QR',
      title: 'Scan + Enter Daily PIN',
      body: 'Scan the entrance QR sticker and type today’s 4-digit PIN. Your session clears automatically at midnight (PHT) or on check-out.',
    },
    {
      tag: 'STEP 03 · PAY',
      title: 'Pause Reminders While Pending',
      body: 'Copy the gym’s GCash details and submit your reference number. Dues reminders pause automatically while the owner verifies it.',
    },
  ],
}

interface SpotlightTourProps {
  role: GymRole
  open: boolean
  onClose: () => void
}

export function SpotlightTour({ role, open, onClose }: SpotlightTourProps) {
  const [index, setIndex] = useState(0)
  if (!open) return null

  const steps = STEPS_BY_ROLE[role]
  const step = steps[Math.min(index, steps.length - 1)]
  const isLast = index >= steps.length - 1

  const handleClose = () => {
    setIndex(0)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Veira feature guide"
    >
      <div className="fc-card relative w-full max-w-sm p-5 shadow-2xl" style={{ background: 'var(--fc-raised-solid)' }}>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close guide"
          className="absolute right-3.5 top-3.5 rounded-full p-1.5 transition-opacity hover:opacity-80"
          style={{ color: 'var(--fc-ink-soft)' }}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-3 flex items-center gap-1.5">
          {steps.map((_, i) => (
            <span
              key={i}
              className="h-1 flex-1 rounded-full transition-colors"
              style={{
                background: i <= index ? 'var(--heat-62)' : 'var(--fc-rule)',
              }}
            />
          ))}
        </div>

        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--heat-80)' }}>
          {step.tag}
        </p>
        <h2 className="mt-1.5 text-lg font-bold tracking-tight" style={{ color: 'var(--fc-ink)' }}>
          {step.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
          {step.body}
        </p>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="text-xs font-medium transition-opacity hover:opacity-80"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            Skip
          </button>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-80"
                style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink)' }}
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? handleClose() : setIndex((i) => i + 1))}
              className="fc-action-btn px-4 py-1.5 text-xs transition-opacity hover:opacity-90"
            >
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
