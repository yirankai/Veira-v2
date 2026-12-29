import { useMemo, useState } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { Input } from '@heroui/react'
import { BellRing, Download, Search, Smartphone } from 'lucide-react'
import { LivePassBadge } from '@/components/LivePassBadge'
import { formatPhp, type FloorStanding } from '@/lib/standing'

export interface OwnerMemberRow {
  membershipId: string
  userId: string
  role: 'owner' | 'staff' | 'member'
  status: 'active' | 'frozen' | 'archived'
  memberCode: string
  fullName: string
  nickname: string | null
  phone: string | null
  planName: string
  monthlyAmountPhp: number
  paidThroughDate: string | null
  standing: FloorStanding
  daysPastDue: number
  deviceBoundAt: string | null
  deviceResetRequestedAt: string | null
}

interface MembersTableProps {
  data: OwnerMemberRow[]
  onApproveReset: (row: OwnerMemberRow) => void
  onToggleFreeze: (row: OwnerMemberRow) => void
  onPing?: (row: OwnerMemberRow) => void
}

export function MembersTable({
  data,
  onApproveReset,
  onToggleFreeze,
  onPing,
}: MembersTableProps) {
  const [globalFilter, setGlobalFilter] = useState('')

  const columns = useMemo<ColumnDef<OwnerMemberRow>[]>(
    () => [
      {
        accessorKey: 'memberCode',
        header: 'Code',
        cell: (info) => (
          <span
            className="font-mono text-xs whitespace-nowrap"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            {info.getValue<string>()}
          </span>
        ),
      },
      {
        accessorKey: 'fullName',
        header: 'Member',
        cell: ({ row }) => (
          <div className="min-w-[160px]">
            <div className="text-sm font-medium whitespace-nowrap">
              {row.original.fullName}
            </div>
            <div className="text-[11px] whitespace-nowrap" style={{ color: 'var(--fc-ink-soft)' }}>
              {row.original.planName} · {formatPhp(row.original.monthlyAmountPhp)}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'standing',
        header: 'Standing',
        cell: ({ row }) => (
          <LivePassBadge
            standing={row.original.standing}
            daysPastDue={row.original.daysPastDue}
          />
        ),
      },
      {
        accessorKey: 'paidThroughDate',
        header: 'Paid Through',
        cell: (info) => (
          <span
            className="font-mono text-xs tabular-nums whitespace-nowrap"
            style={{ color: 'var(--fc-ink-soft)' }}
          >
            {info.getValue<string | null>() || 'Unpaid'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {onPing && row.original.role !== 'owner' && (
              <button
                type="button"
                onClick={() => onPing(row.original)}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85"
                style={{
                  borderColor: 'rgba(255, 84, 13, 0.35)',
                  background: 'rgba(255, 84, 13, 0.12)',
                  color: '#ff942b',
                }}
              >
                <BellRing className="h-3 w-3" />
                Ping
              </button>
            )}
            {row.original.deviceBoundAt && (
              <button
                type="button"
                onClick={() => onApproveReset(row.original)}
                className={
                  row.original.deviceResetRequestedAt
                    ? 'fc-action-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]'
                    : 'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:opacity-80'
                }
                style={
                  row.original.deviceResetRequestedAt
                    ? undefined
                    : { borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }
                }
              >
                <Smartphone className="h-3 w-3" />
                Reset Device
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleFreeze(row.original)}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
              style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
            >
              {row.original.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
            </button>
          </div>
        ),
      },
    ],
    [onApproveReset, onToggleFreeze, onPing]
  )

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  })

  const filteredRows = table.getRowModel().rows.map((r) => r.original)

  const exportCsv = () => {
    const header = [
      'member_code',
      'full_name',
      'role',
      'status',
      'plan_name',
      'monthly_amount_php',
      'paid_through_date',
      'standing',
      'days_past_due',
    ]
    const lines = [
      header.join(','),
      ...data.map((r) =>
        [
          r.memberCode,
          `"${r.fullName.replace(/"/g, '""')}"`,
          r.role,
          r.status,
          `"${r.planName.replace(/"/g, '""')}"`,
          r.monthlyAmountPhp,
          r.paidThroughDate || '',
          r.standing,
          r.daysPastDue,
        ].join(',')
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `veira-members-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--fc-ink-faint)' }}
          />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Search roster..."
            className="w-full rounded-xl border border-[var(--fc-rule)] bg-[var(--fc-raised-solid)] py-2.5 pl-9 pr-3 text-sm text-[var(--fc-ink)] outline-none placeholder:text-[var(--fc-ink-faint)]"
          />
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-85 whitespace-nowrap"
          style={{
            borderColor: 'var(--fc-rule)',
            background: 'var(--fc-raised-solid)',
            color: 'var(--fc-ink)',
          }}
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Export CSV</span>
          <span className="sm:hidden">CSV</span>
        </button>
      </div>

      {/* Mobile stacked list (zero horizontal scroll) */}
      <div className="fc-card fc-hairline-list overflow-hidden md:hidden">
        {filteredRows.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
            No members matched.
          </p>
        ) : (
          filteredRows.map((row) => (
            <div key={row.membershipId} className="space-y-2 px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{row.fullName}</p>
                  <p className="font-mono text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                    {row.memberCode}
                  </p>
                </div>
                <LivePassBadge
                  standing={row.standing}
                  daysPastDue={row.daysPastDue}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate" style={{ color: 'var(--fc-ink-soft)' }}>
                  {row.planName} · {formatPhp(row.monthlyAmountPhp)}
                </span>
                <span
                  className="shrink-0 font-mono text-[11px] tabular-nums whitespace-nowrap"
                  style={{ color: 'var(--fc-ink-soft)' }}
                >
                  {row.paidThroughDate || 'Unpaid'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onPing && row.role !== 'owner' && (
                  <button
                    type="button"
                    onClick={() => onPing(row)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'rgba(255, 84, 13, 0.35)',
                      background: 'rgba(255, 84, 13, 0.12)',
                      color: '#ff942b',
                    }}
                  >
                    <BellRing className="h-3 w-3" />
                    Ping
                  </button>
                )}
                {row.deviceBoundAt && (
                  <button
                    type="button"
                    onClick={() => onApproveReset(row)}
                    className={
                      row.deviceResetRequestedAt
                        ? 'fc-action-btn inline-flex items-center gap-1 px-3 py-1.5 text-[11px]'
                        : 'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium'
                    }
                    style={
                      row.deviceResetRequestedAt
                        ? undefined
                        : { borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }
                    }
                  >
                    <Smartphone className="h-3 w-3" />
                    Reset Device
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleFreeze(row)}
                  className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium"
                  style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
                >
                  {row.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
                </button>
              </div>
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
                  className="px-4 py-8 text-center text-xs"
                  style={{ color: 'var(--fc-ink-soft)' }}
                >
                  No members matched.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
