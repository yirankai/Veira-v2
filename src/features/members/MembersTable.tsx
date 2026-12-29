import { useMemo, useState } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { Button, Input } from '@heroui/react'
import { Download, Search, Smartphone } from 'lucide-react'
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
}

export function MembersTable({
  data,
  onApproveReset,
  onToggleFreeze,
}: MembersTableProps) {
  const [globalFilter, setGlobalFilter] = useState('')

  const columns = useMemo<ColumnDef<OwnerMemberRow>[]>(
    () => [
      {
        accessorKey: 'memberCode',
        header: 'Code',
        cell: (info) => (
          <span className="font-mono text-xs text-slate-300">
            {info.getValue<string>()}
          </span>
        ),
      },
      {
        accessorKey: 'fullName',
        header: 'Member',
        cell: ({ row }) => (
          <div>
            <div className="text-sm font-medium text-white">
              {row.original.fullName}
            </div>
            <div className="text-[11px] text-slate-400">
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
          <span className="text-xs text-slate-300 tabular-nums">
            {info.getValue<string | null>() || 'Unpaid'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            {row.original.deviceBoundAt && (
              <Button
                size="sm"
                variant={row.original.deviceResetRequestedAt ? 'primary' : 'secondary'}
                onPress={() => onApproveReset(row.original)}
              >
                <Smartphone className="mr-1 h-3 w-3" />
                Reset Device
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onPress={() => onToggleFreeze(row.original)}
            >
              {row.original.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
            </Button>
          </div>
        ),
      },
    ],
    [onApproveReset, onToggleFreeze]
  )

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  })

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Search roster..."
            className="w-full rounded-xl border border-white/10 bg-[#121720] py-2 pl-9 pr-3 text-sm text-white"
          />
        </div>

        <Button size="sm" variant="secondary" onPress={exportCsv}>
          <Download className="mr-1.5 h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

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
                  className="px-4 py-8 text-center text-xs text-slate-400"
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
