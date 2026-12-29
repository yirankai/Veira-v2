import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import {
  MembersTable,
  type OwnerMemberRow,
} from '@/features/members/MembersTable'
import {
  approveDeviceResetFn,
  getOwnerMembersFn,
  updateMemberFn,
} from '@/features/members/members.functions'

export const Route = createFileRoute('/owner/members')({
  component: OwnerMembersPage,
})

function OwnerMembersPage() {
  const qc = useQueryClient()
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['owner-members'],
    queryFn: () => getOwnerMembersFn(),
  })

  const handleApproveReset = async (row: OwnerMemberRow) => {
    setNotice(null)
    setError(null)
    try {
      await approveDeviceResetFn({ data: { membershipId: row.membershipId } })
      setNotice(`Approved device reset for ${row.fullName}. They can bind a new phone on next login.`)
      void qc.invalidateQueries({ queryKey: ['owner-members'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve device reset.')
    }
  }

  const handleToggleFreeze = async (row: OwnerMemberRow) => {
    setNotice(null)
    setError(null)
    const nextStatus = row.status === 'frozen' ? 'active' : 'frozen'
    try {
      await updateMemberFn({
        data: { membershipId: row.membershipId, status: nextStatus },
      })
      setNotice(`Updated ${row.fullName} to ${nextStatus}.`)
      void qc.invalidateQueries({ queryKey: ['owner-members'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member.')
    }
  }

  return (
    <AppShell role="owner">
      <div className="space-y-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Users className="h-5 w-5 text-emerald-400" />
            Member Roster &amp; Device Resets
          </h1>
          <p className="text-xs text-slate-400">
            Manage active memberships, approve one-time phone swaps, and export CSV records.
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

        <MembersTable
          data={query.data ?? []}
          onApproveReset={handleApproveReset}
          onToggleFreeze={handleToggleFreeze}
        />
      </div>
    </AppShell>
  )
}
