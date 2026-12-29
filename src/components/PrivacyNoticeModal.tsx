import { Modal } from '@heroui/react'
import { ShieldCheck, EyeOff, Smartphone, Clock } from 'lucide-react'
import { PRIVACY_VERSION } from '@/lib/schemas'

interface PrivacyNoticeModalProps {
  isOpen: boolean
  onClose: () => void
  onAccept?: () => void
}

export function PrivacyNoticeModal({
  isOpen,
  onClose,
  onAccept,
}: PrivacyNoticeModalProps) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Container>
        <Modal.Dialog
          className="max-w-md rounded-[28px] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)]"
          style={{
            background: 'var(--fc-raised-solid)',
            border: '1px solid var(--fc-rule)',
            color: 'var(--fc-ink)',
          }}
        >
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-2xl"
                style={{
                  background: 'rgba(255, 84, 13, 0.14)',
                  border: '1px solid rgba(255, 148, 43, 0.32)',
                  color: 'var(--heat-80)',
                }}
              >
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <Modal.Heading className="fc-display text-lg leading-tight">
                  Privacy Notice (R.A. 10173)
                </Modal.Heading>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                  Data Privacy Act of 2012 · Version {PRIVACY_VERSION}
                </p>
              </div>
            </div>
          </Modal.Header>

          <div className="fc-lit-rule my-1" />

          <Modal.Body className="space-y-4 text-sm" style={{ color: 'var(--fc-ink-soft)' }}>
            <p className="leading-relaxed" style={{ color: 'var(--fc-ink)' }}>
              Veira replaces paper gym logbooks with a minimal, private digital check-in.
              <span className="mt-1.5 block text-xs" style={{ color: 'var(--heat-80)' }}>
                (Bisaya: Gipuli sa Veira ang papel nga logbook — gamay ra nga impormasyon ang among tigomon ug luwas kini.)
              </span>
            </p>

            <ul
              className="fc-hairline-list overflow-hidden rounded-[22px]"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid var(--fc-rule)',
              }}
            >
              <li className="flex gap-3 p-3.5">
                <EyeOff className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--fc-paid)' }} />
                <div>
                  <p className="text-[13px] font-semibold" style={{ color: 'var(--fc-ink)' }}>
                    Entrance QR check-in only
                  </p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    Check-in only happens when you scan the entrance QR code.
                  </p>
                </div>
              </li>
              <li className="flex gap-3 p-3.5">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--heat-80)' }} />
                <div>
                  <p className="text-[13px] font-semibold" style={{ color: 'var(--fc-ink)' }}>
                    One phone per membership
                  </p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    A random hashed device token binds your account to this phone to prevent screenshot sharing.
                  </p>
                </div>
              </li>
              <li className="flex gap-3 p-3.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--fc-pending)' }} />
                <div>
                  <p className="text-[13px] font-semibold" style={{ color: 'var(--fc-ink)' }}>
                    Only staff &amp; owner see payment standing
                  </p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    Other gym members never see your overdue days, GCash references, or phone number.
                  </p>
                </div>
              </li>
            </ul>

            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fc-ink-soft)' }}>
              You may request correction, export, or deletion of your personal data from the gym owner at any time under the Philippine Data Privacy Act (R.A. 10173).
            </p>
          </Modal.Body>

          <Modal.Footer className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-85"
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid var(--fc-rule)',
                color: 'var(--fc-ink)',
              }}
            >
              Close
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept()
                  onClose()
                }}
                className="fc-action-btn px-5 py-2.5 text-xs font-bold"
              >
                I Understand &amp; Agree
              </button>
            )}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
