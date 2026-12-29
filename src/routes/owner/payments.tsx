import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { Button } from '@heroui/react'
import { AlertTriangle, Check, Receipt, X } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import {
  getOwnerPaymentsFn,
  verifyPaymentFn,
} from '@/features/payments/payments.functions'
import { formatManilaTime, formatPhp } from '@/lib/standing'

export const Route = createFileRoute('/owner/payments')({
  component: OwnerPaymentsPage,
})

interface PaymentRow {
  id: string
  memberCode: string
  memberName: string
  amountPhp: number
  monthsCovered: number
  method: 'cash' | 'gcash' | 'maya' | 'bank'
  rawRef: string | null
  normalizedRef: string | null
  verificationStatus: 'pending_verification' | 'verified' | 'rejected'
  notes: string | null
  createdAt: string
  verifiedAt: string | null
  duplicateRefAlert: boolean
}

function OwnerPaymentsPage() {
  const qc = useQueryClient()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['owner-payments'],
    queryFn: () => getOwnerPaymentsFn(),
  })

  const handleDecision = async (row: PaymentRow, decision: 'verify' | 'reject') => {
    setBusyId(row.id)
    setError(null)
    setNotice(null)
    try {
      await verifyPaymentFn({
        data: {
          paymentId: row.id,
          decision,
          reason: decision === 'reject' ? 'Unmatched reference in GCash/cash drawer' : undefined,
        },
      })
      setNotice(
        decision === 'verify'
          ? `Verified ${formatPhp(row.amountPhp)} for ${row.memberName} and extended paid-through date.`
          : `Rejected payment record for ${row.memberName}.`
      )
      void qc.invalidateQueries({ queryKey: ['owner-payments'] })
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment.')
    } finally {
      setBusyId(null)
    }
  }

  const columns = useMemo<ColumnDef<PaymentRow>[]>(
    () => [
      {
        accessorKey: 'memberName',
        header: 'Member',
        cell: ({ row }) => (
          <div>
            <div className="text-sm font-medium text-white">{row.original.memberName}</div>
            <div className="font-mono text-[11px] text-slate-400">
              {row.original.memberCode}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'amountPhp',
        header: 'Amount',
        cell: ({ row }) => (
          <div className="text-sm font-semibold tabular-nums text-white">
            {formatPhp(row.original.amountPhp)}
            <span className="ml-1 text-[11px] font-normal text-slate-400">
              ({row.original.monthsCovered}m)
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'method',
        header: 'Method / Ref',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <span className="inline-block rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-200">
              {row.original.method}
            </span>
            <div className="font-mono text-xs text-slate-300">
              {row.original.normalizedRef || 'Cash receipt'}
            </div>
            {row.original.duplicateRefAlert && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                Duplicate ref alert
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'verificationStatus',
        header: 'Status',
        cell: ({ row }) => {
          const st = row.original.verificationStatus
          const cls =
            st === 'verified'
              ? 'bg-emerald-500/15 text-emerald-300'
              : st === 'rejected'
                ? 'bg-red-500/15 text-red-300'
                : 'bg-blue-500/15 text-blue-300'
          return (
            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${cls}`}>
              {st}
            </span>
          )
        },
      },
      {
        accessorKey: 'createdAt',
        header: 'Logged',
        cell: (info) => (
          <span className="text-xs text-slate-400 tabular-nums">
            {formatManilaTime(info.getValue<string>())}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Review',
        cell: ({ row }) =>
          row.original.verificationStatus === 'pending_verification' ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="primary"
                isPending={busyId === row.original.id}
                onPress={() => void handleDecision(row.original, 'verify')}
              >
                <Check className="mr-1 h-3.5 w-3.5" />
                Verify
              </Button>
              <Button
                size="sm"
                variant="ghost"
                isDisabled={busyId === row.original.id}
                onPress={() => void handleDecision(row.original, 'reject')}
              >
                <X className="h-3.5 w-3.5 text-red-300" />
              </Button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-500">—</span>
          ),
      },
    ],
    [busyId]
  )

  const table = useReactTable({
    data: query.data ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <AppShell role="owner">
      <div className="space-y-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Receipt className="h-5 w-5 text-emerald-400" />
            Payments Ledger &amp; Verification Queue
          </h1>
          <p className="text-xs text-slate-400">
            Append-only money trail. Owner approval extends paid_through_date atomically.
          </p>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#121720]">
          <table className="w-full border-collapse text-left">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-white/10 bg-white/[0.02]">
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-white/5">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.02]">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
              {table.getRowModel().rows.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-10 text-center text-xs text-slate-400"
                  >
                    {query.isError
                      ? 'Sign in as Owner with Supabase configured to inspect payment records.'
                      : 'No payment records yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  )
}
