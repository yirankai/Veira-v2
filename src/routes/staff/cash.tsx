import { useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Label, TextField } from '@heroui/react'
import { Banknote, CheckCircle2 } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { searchMembersForCheckInFn } from '@/features/checkin/checkin.functions'
import { logCashPaymentFn } from '@/features/payments/payments.functions'
import { formatPhp } from '@/lib/standing'

export const Route = createFileRoute('/staff/cash')({
  validateSearch: (search: Record<string, unknown>) => ({
    membershipId: typeof search.membershipId === 'string' ? search.membershipId : '',
  }),
  component: StaffCashPage,
})

function StaffCashPage() {
  const { membershipId: initialMembershipId } = Route.useSearch()
  const qc = useQueryClient()
  const [membershipId, setMembershipId] = useState(initialMembershipId)
  const [amount, setAmount] = useState('650')
  const [months, setMonths] = useState('1')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const membersQuery = useQuery({
    queryKey: ['staff-member-search', ''],
    queryFn: () => searchMembersForCheckInFn({ data: { query: '' } }),
  })

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setResult(null)
    if (!membershipId) {
      setError('Please select a member.')
      return
    }

    setSubmitting(true)
    try {
      await logCashPaymentFn({
        data: {
          membershipId,
          amountPhp: Number(amount),
          monthsCovered: Number(months),
          notes: notes || null,
        },
      })
      setResult(
        `Logged ${formatPhp(Number(amount))} cash receipt as pending_verification for owner approval.`
      )
      setNotes('')
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log cash receipt.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppShell role="staff">
      <div className="mx-auto max-w-lg space-y-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Banknote className="h-5 w-5 text-emerald-400" />
            Log Cash Receipt
          </h1>
          <p className="text-xs text-slate-400">
            Append-only money trail. Staff entries start as{' '}
            <span className="text-blue-300">pending_verification</span> until the owner confirms.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#121720] p-6"
        >
          <div>
            <label className="mb-1 block text-xs text-slate-300">Member</label>
            <select
              value={membershipId}
              onChange={(e) => {
                const id = e.target.value
                setMembershipId(id)
                const found = membersQuery.data?.find((m) => m.membershipId === id)
                if (found) setAmount(String(found.monthlyAmountPhp))
              }}
              className="w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
              required
            >
              <option value="">Select member...</option>
              {(membersQuery.data ?? []).map((m) => (
                <option key={m.membershipId} value={m.membershipId}>
                  {m.memberCode} — {m.fullName} ({formatPhp(m.monthlyAmountPhp)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField name="amount" value={amount} onChange={setAmount} isRequired>
              <Label className="text-xs text-slate-300">Amount (PHP)</Label>
              <Input
                type="number"
                min="1"
                step="0.01"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
              />
            </TextField>

            <TextField name="months" value={months} onChange={setMonths} isRequired>
              <Label className="text-xs text-slate-300">Months Covered</Label>
              <Input
                type="number"
                min="1"
                max="24"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
              />
            </TextField>
          </div>

          <TextField name="notes" value={notes} onChange={setNotes}>
            <Label className="text-xs text-slate-300">Receipt note (optional)</Label>
            <Input
              placeholder="e.g., Paid ₱650 cash before bench press"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white"
            />
          </TextField>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {result && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{result}</span>
            </div>
          )}

          <Button type="submit" variant="primary" className="w-full" isPending={submitting}>
            Append Cash Receipt
          </Button>
        </form>
      </div>
    </AppShell>
  )
}
