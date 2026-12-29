import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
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

function statusPillClass(st: PaymentRow['verificationStatus']) {
  if (st === 'verified') return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
  if (st === 'rejected') return 'bg-red-500/15 text-red-300 border border-red-500/30'
  return 'bg-yellow-400/15 text-yellow-300 border border-yellow-400/30'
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

  const rows = query.data ?? []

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
          ? `Verified ${formatPhp(row.amountPhp)} for ${row.memberName}.`
          : `Rejected payment for ${row.memberName}.`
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
          <div className="min-w-[140px]">
            <div className="text-sm font-medium whitespace-nowrap">{row.original.memberName}</div>
            <div className="font-mono text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
              {row.original.memberCode}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'amountPhp',
        header: 'Amount',
        cell: ({ row }) => (
          <div className="text-sm font-semibold tabular-nums whitespace-nowrap">
            {formatPhp(row.original.amountPhp)}
            <span className="ml-1 text-[11px] font-normal" style={{ color: 'var(--fc-ink-soft)' }}>
              {row.original.monthsCovered}m
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'method',
        header: 'Method / Ref',
        cell: ({ row }) => (
          <div className="space-y-0.5 whitespace-nowrap">
            <span
              className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
              style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--fc-ink)' }}
            >
              {row.original.method}
            </span>
            <div className="font-mono text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              {row.original.normalizedRef || 'Cash receipt'}
            </div>
            {row.original.duplicateRefAlert && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                Duplicate ref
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
          return (
            <span
              className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(st)}`}
            >
              {st.replace('_', ' ')}
            </span>
          )
        },
      },
      {
        accessorKey: 'createdAt',
        header: 'Logged',
        cell: (info) => (
          <span
            className="text-xs tabular-nums whitespace-nowrap"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            {formatManilaTime(info.getValue<string>())}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Review',
        cell: ({ row }) =>
          row.original.verificationStatus === 'pending_verification' ? (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <button
                type="button"
                disabled={busyId === row.original.id}
                onClick={() => void handleDecision(row.original, 'verify')}
                className="fc-action-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" />
                Verify
              </button>
              <button
                type="button"
                disabled={busyId === row.original.id}
                onClick={() => void handleDecision(row.original, 'reject')}
                aria-label="Reject payment"
                className="rounded-lg border p-1.5 transition-opacity hover:opacity-80 disabled:opacity-50"
                style={{ borderColor: 'var(--fc-rule)', color: '#f04438' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-[11px]" style={{ color: 'var(--fc-ink-faint)' }}>
              —
            </span>
          ),
      },
    ],
    [busyId]
  )

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <AppShell role="owner">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="fc-display flex items-center gap-2 text-xl sm:text-2xl">
              <Receipt className="h-5 w-5 shrink-0" style={{ color: 'var(--heat-62)' }} />
              Payments
            </h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              Append-only ledger. Approving extends paid-through date atomically.
            </p>
          </div>
          <span
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums"
            style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
          >
            {rows.length} {rows.length === 1 ? 'record' : 'records'}
          </span>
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

        {/* Mobile stacked list (zero horizontal scroll) */}
        <div className="fc-card fc-hairline-list overflow-hidden md:hidden">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
              {query.isError
                ? 'Sign in as Owner with Supabase configured to inspect payment records.'
                : 'No payment records yet.'}
            </p>
          ) : (
            rows.map((row) => (
              <div key={row.id} className="space-y-2.5 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{row.memberName}</p>
                    <p className="font-mono text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                      {row.memberCode} · {formatManilaTime(row.createdAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold tabular-nums">{formatPhp(row.amountPhp)}</p>
                    <p className="text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                      {row.monthsCovered} {row.monthsCovered === 1 ? 'mo' : 'mos'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                      style={{ background: 'rgba(255,255,255,0.08)' }}
                    >
                      {row.method}
                    </span>
                    <span
                      className="truncate font-mono text-[11px]"
                      style={{ color: 'var(--fc-ink-soft)' }}
                    >
                      {row.normalizedRef || 'Cash receipt'}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${statusPillClass(row.verificationStatus)}`}
                  >
                    {row.verificationStatus.replace('_', ' ')}
                  </span>
                </div>

                {row.duplicateRefAlert && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Duplicate reference detected
                  </p>
                )}

                {row.verificationStatus === 'pending_verification' && (
                  <div className="grid grid-cols-[1fr_auto] gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === row.id}
                      onClick={() => void handleDecision(row, 'verify')}
                      className="fc-action-btn inline-flex items-center justify-center gap-1.5 py-2 text-xs disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Verify Payment
                    </button>
                    <button
                      type="button"
                      disabled={busyId === row.id}
                      onClick={() => void handleDecision(row, 'reject')}
                      className="rounded-xl border px-3 py-2 text-xs font-medium disabled:opacity-50"
                      style={{ borderColor: 'var(--fc-rule)', color: '#f04438' }}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop crisp table */}
        <div className="fc-card hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b" style={{ borderColor: 'var(--fc-rule)' }}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap"
                      style={{ color: 'var(--fc-ink-soft)' }}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="fc-hairline-list">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-white/[0.02]">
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
                    className="px-4 py-10 text-center text-xs"
                    style={{ color: 'var(--fc-ink-soft)' }}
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
