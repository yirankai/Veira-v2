import { useState, type FormEvent } from 'react'
import { Modal, Button, Input, Label, TextField } from '@heroui/react'
import { CreditCard, Smartphone } from 'lucide-react'
import { submitPaymentProofFn } from './payments.functions'
import { formatPhp } from '@/lib/standing'

interface PaymentProofModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmitted: () => void
  defaultAmountPhp: number
  gcashAccountName?: string | null
  gcashNumber?: string | null
}

export function PaymentProofModal({
  isOpen,
  onClose,
  onSubmitted,
  defaultAmountPhp,
  gcashAccountName,
  gcashNumber,
}: PaymentProofModalProps) {
  const [method, setMethod] = useState<'gcash' | 'maya' | 'bank'>('gcash')
  const [amount, setAmount] = useState(String(defaultAmountPhp || 650))
  const [months, setMonths] = useState('1')
  const [rawRef, setRawRef] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await submitPaymentProofFn({
        data: {
          method,
          amountPhp: Number(amount),
          monthsCovered: Number(months),
          rawRef,
          notes: notes || null,
        },
      })
      setRawRef('')
      setNotes('')
      onSubmitted()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit proof.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Container>
        <Modal.Dialog className="max-w-md rounded-[28px] border border-[var(--fc-rule)] bg-[var(--fc-raised-solid)] text-[var(--fc-ink)] shadow-2xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF540D]/15 text-[#FF942B] border border-[#FF942B]/30">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <Modal.Heading className="text-base font-semibold">
                  Submit Payment Proof
                </Modal.Heading>
                <p className="text-[11px] text-slate-400">
                  Immediately pauses reminder pings while owner verifies.
                </p>
              </div>
            </div>
          </Modal.Header>

          <form onSubmit={handleSubmit}>
            <Modal.Body className="space-y-3.5">
              {gcashNumber && (
                <div className="flex items-center gap-3 rounded-xl border border-[#FF942B]/30 bg-[#FF540D]/10 p-3 text-xs text-[#FFE8D4]">
                  <Smartphone className="h-4 w-4 shrink-0 text-[#FF942B]" />
                  <div>
                    <p className="font-semibold">{gcashAccountName || 'Gym GCash'}</p>
                    <p className="font-mono text-[#FFD185]">{gcashNumber}</p>
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                {(['gcash', 'maya', 'bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`flex-1 rounded-lg py-2 text-xs font-medium uppercase transition-colors ${
                      method === m
                        ? 'bg-[#FF540D]/20 text-[#FF942B] ring-1 ring-[#FF942B]/45'
                        : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <TextField name="amount" value={amount} onChange={setAmount} isRequired>
                  <Label className="text-xs text-slate-300">Amount (PHP)</Label>
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                  />
                </TextField>
                <TextField name="months" value={months} onChange={setMonths} isRequired>
                  <Label className="text-xs text-slate-300">Months</Label>
                  <Input
                    type="number"
                    min="1"
                    max="24"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                  />
                </TextField>
              </div>

              <TextField name="rawRef" value={rawRef} onChange={setRawRef} isRequired>
                <Label className="text-xs text-slate-300">Reference Number</Label>
                <Input
                  placeholder="e.g., 9041 8821 3304"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 font-mono text-sm text-white"
                />
              </TextField>

              <TextField name="notes" value={notes} onChange={setNotes}>
                <Label className="text-xs text-slate-300">Notes (optional)</Label>
                <Input
                  placeholder={`Sent ${formatPhp(Number(amount) || 0)} during session`}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                />
              </TextField>

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {error}
                </div>
              )}
            </Modal.Body>

            <Modal.Footer className="flex justify-end gap-2">
              <Button variant="secondary" onPress={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isPending={submitting}>
                Submit Proof
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
