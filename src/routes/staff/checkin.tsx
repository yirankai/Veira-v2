import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input } from '@heroui/react'
import {
  CloudOff,
  RefreshCw,
  Search,
  UserCheck,
  Wifi,
} from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { LivePassBadge } from '@/components/LivePassBadge'
import {
  searchMembersForCheckInFn,
  staffManualCheckInFn,
} from '@/features/checkin/checkin.functions'
import {
  createClientEventId,
  enqueueOfflineCheckIn,
  readOfflineQueue,
  removeQueuedCheckIns,
  type QueuedCheckIn,
} from '@/lib/offline-queue'

export const Route = createFileRoute('/staff/checkin')({
  component: StaffCheckInPage,
})

function StaffCheckInPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [queue, setQueue] = useState<QueuedCheckIn[]>([])
  const [syncing, setSyncing] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
    void readOfflineQueue().then(setQueue)

    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const membersQuery = useQuery({
    queryKey: ['staff-member-search', search],
    queryFn: () => searchMembersForCheckInFn({ data: { query: search } }),
    enabled: isOnline,
  })

  const handleCheckIn = async (member: {
    membershipId: string
    fullName: string
    memberCode: string
  }) => {
    setNotice(null)
    const clientEventId = createClientEventId()
    const capturedAt = new Date().toISOString()

    if (!navigator.onLine) {
      const updated = await enqueueOfflineCheckIn({
        clientEventId,
        membershipId: member.membershipId,
        memberName: member.fullName,
        memberCode: member.memberCode,
        capturedAt,
      })
      setQueue(updated)
      setNotice(`Queued offline for ${member.fullName}. Tap Sync Now when back online.`)
      return
    }

    try {
      await staffManualCheckInFn({
        data: {
          membershipId: member.membershipId,
          clientEventId,
          capturedAt,
          source: 'staff_manual',
        },
      })
      setNotice(`Checked in ${member.fullName}.`)
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    } catch {
      const updated = await enqueueOfflineCheckIn({
        clientEventId,
        membershipId: member.membershipId,
        memberName: member.fullName,
        memberCode: member.memberCode,
        capturedAt,
      })
      setQueue(updated)
      setNotice(`Connection hiccup — queued ${member.fullName} offline safely.`)
    }
  }

  const handleSyncNow = async () => {
    if (!queue.length) return
    setSyncing(true)
    setNotice(null)
    const syncedIds: string[] = []
    for (const item of queue) {
      try {
        await staffManualCheckInFn({
          data: {
            membershipId: item.membershipId,
            clientEventId: item.clientEventId,
            capturedAt: item.capturedAt,
            source: 'offline_sync',
          },
        })
        syncedIds.push(item.clientEventId)
      } catch {
        break
      }
    }
    const remaining = await removeQueuedCheckIns(syncedIds)
    setQueue(remaining)
    setSyncing(false)
    if (syncedIds.length > 0) {
      setNotice(`Synced ${syncedIds.length} queued check-in${syncedIds.length === 1 ? '' : 's'} idempotently.`)
      void qc.invalidateQueries({ queryKey: ['live-floor'] })
    }
  }

  return (
    <AppShell role="staff">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Manual Desk Check-In</h1>
            <p className="text-xs text-slate-400">
              Quick-search fallback when a member has a dead battery or weak mobile data.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
            {queue.length > 0 && (
              <Button
                size="sm"
                variant="primary"
                isPending={syncing}
                onPress={handleSyncNow}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Sync Now ({queue.length})
              </Button>
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, nickname, or member code (e.g., IYT-101)..."
            className="w-full rounded-xl border border-white/10 bg-[#121720] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-[#121720]">
          {membersQuery.isLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading members...</div>
          ) : membersQuery.data && membersQuery.data.length > 0 ? (
            membersQuery.data.map((m) => (
              <div
                key={m.membershipId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{m.fullName}</span>
                    {m.nickname && (
                      <span className="text-xs text-slate-400">({m.nickname})</span>
                    )}
                    <LivePassBadge standing={m.standing} daysPastDue={m.daysPastDue} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {m.memberCode} · {m.planName}
                  </p>
                </div>
                <Button size="sm" variant="primary" onPress={() => void handleCheckIn(m)}>
                  <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                  Check In
                </Button>
              </div>
            ))
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              {membersQuery.isError
                ? 'Connect Supabase & sign in as Staff/Owner to search live members.'
                : 'No matching members found.'}
            </div>
          )}
        </div>

        {queue.length > 0 && (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
              Queued Offline ({queue.length})
            </h2>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
              {queue.map((item) => (
                <li key={item.clientEventId} className="flex items-center justify-between">
                  <span>
                    {item.memberName} ({item.memberCode})
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {item.clientEventId.slice(0, 8)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AppShell>
  )
}
