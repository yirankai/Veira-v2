import { Modal, Button } from '@heroui/react'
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
        <Modal.Dialog className="max-w-lg border border-white/10 bg-[#121720] text-[#f3f6fa]">
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <Modal.Heading className="text-lg font-semibold">
                  Privacy Notice (R.A. 10173)
                </Modal.Heading>
                <p className="text-xs text-slate-400">
                  Data Privacy Act of 2012 · Version {PRIVACY_VERSION}
                </p>
              </div>
            </div>
          </Modal.Header>

          <Modal.Body className="space-y-4 text-sm text-slate-300">
            <p className="leading-relaxed">
              Veira replaces paper gym logbooks with a minimal, private digital check-in.
              <span className="mt-1 block text-xs text-emerald-300/90">
                (Bisaya: Gipuli sa Veira ang papel nga logbook — gamay ra nga impormasyon ang among tigomon ug luwas kini.)
              </span>
            </p>

            <ul className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <li className="flex gap-3">
                <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div>
                  <p className="font-medium text-white">Entrance QR check-in only</p>
                  <p className="text-xs text-slate-400">
                    Check-in only happens when you scan the entrance QR code.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                <div>
                  <p className="font-medium text-white">One phone per membership</p>
                  <p className="text-xs text-slate-400">
                    A random hashed device token binds your account to this phone to prevent screenshot sharing.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-medium text-white">Only staff &amp; owner see payment standing</p>
                  <p className="text-xs text-slate-400">
                    Other gym members never see your overdue days, GCash references, or phone number.
                  </p>
                </div>
              </li>
            </ul>

            <p className="text-xs text-slate-400">
              You may request correction, export, or deletion of your personal data from the gym owner at any time under the Philippine Data Privacy Act (R.A. 10173).
            </p>
          </Modal.Body>

          <Modal.Footer className="flex justify-end gap-2">
            <Button variant="secondary" onPress={onClose}>
              Close
            </Button>
            {onAccept && (
              <Button
                variant="primary"
                onPress={() => {
                  onAccept()
                  onClose()
                }}
              >
                I Understand &amp; Agree
              </Button>
            )}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
