import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
import { pingMemberDirectFn } from '@/features/floor/floor.functions'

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

  const handlePing = async (row: OwnerMemberRow) => {
    setNotice(null)
    setError(null)
    try {
      await pingMemberDirectFn({ data: { membershipId: row.membershipId } })
      setNotice(`Ping sent to ${row.fullName} — delivered to their phone & Messages.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send ping.')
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
          <h1 className="fc-display text-2xl">Members</h1>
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
          onPing={handlePing}
        />
      </div>
    </AppShell>
  )
}
