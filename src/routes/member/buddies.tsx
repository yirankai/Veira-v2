import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Check, Copy, Send, UserMinus, X } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import {
  listBuddiesFn,
  listBuddyMessagesFn,
  respondBuddyRequestFn,
  sendBuddyMessageFn,
  sendBuddyRequestFn,
  type BuddyMessageRow,
  type BuddySummary,
} from '@/features/buddies/buddies.functions'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { formatManilaTime } from '@/lib/standing'

export const Route = createFileRoute('/member/buddies')({
  component: MemberBuddiesPage,
})

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'M'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function formatRelative(iso?: string | null): string {
  if (!iso) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return 'now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d`
  return `${Math.floor(days / 7)}w`
}

function AvatarCircle({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'h-9 w-9 text-xs' : 'h-12 w-12 text-sm'
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold tracking-wide ${dim}`}
      style={{
        background: '#1c1c1e',
        border: '1px solid rgba(255,255,255,0.1)',
        color: '#f5f6f8',
      }}
    >
      {getInitials(name)}
    </div>
  )
}

function MemberBuddiesPage() {
  const qc = useQueryClient()
  const [view, setView] = useState<'inbox' | 'requests'>('inbox')
  const [codeInput, setCodeInput] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeBuddy, setActiveBuddy] = useState<BuddySummary | null>(null)
  const [draft, setDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const channelRef = useRef<ReturnType<ReturnType<typeof createBrowserSupabase>['channel']> | null>(null)

  const buddiesQuery = useQuery({
    queryKey: ['member-buddies'],
    queryFn: () => listBuddiesFn(),
    refetchInterval: activeBuddy ? false : 8_000,
    refetchIntervalInBackground: false,
  })

  const messagesQuery = useQuery({
    queryKey: ['buddy-messages', activeBuddy?.connectionId],
    queryFn: () =>
      listBuddyMessagesFn({ data: { connectionId: activeBuddy!.connectionId } }),
    enabled: Boolean(activeBuddy),
    refetchInterval: activeBuddy ? 3_000 : false,
    refetchIntervalInBackground: false,
  })

  // Dual-layer Supabase Realtime: instant broadcast + postgres_changes backup
  useEffect(() => {
    if (!activeBuddy || !isSupabaseConfigured()) return
    const supabase = createBrowserSupabase()

    const appendUnique = (incoming: BuddyMessageRow) => {
      qc.setQueryData<BuddyMessageRow[]>(
        ['buddy-messages', activeBuddy.connectionId],
        (prev = []) => {
          if (prev.some((m) => m.id === incoming.id)) return prev
          return [...prev, incoming]
        }
      )
    }

    const channel = supabase
      .channel(`buddy-chat-${activeBuddy.connectionId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'new_message' }, ({ payload }) => {
        const msg = payload as BuddyMessageRow | undefined
        if (msg?.id && msg.connectionId === activeBuddy.connectionId) {
          appendUnique(msg)
        }
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'buddy_messages',
          filter: `connection_id=eq.${activeBuddy.connectionId}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string
            connection_id: string
            sender_membership_id: string
            body: string
            created_at: string
          }
          appendUnique({
            id: row.id,
            connectionId: row.connection_id,
            senderMembershipId: row.sender_membership_id,
            body: row.body,
            createdAt: row.created_at,
          })
        }
      )
      .subscribe()

    channelRef.current = channel
    return () => {
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [activeBuddy, qc])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messagesQuery.data?.length])

  const d = buddiesQuery.data
  const myId = d?.myMembershipId
  const incomingCount = d?.incoming.length ?? 0

  const handleCopyMyCode = async () => {
    if (!d?.myMemberCode) return
    try {
      await navigator.clipboard.writeText(d.myMemberCode)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      setNotice(`Your code: ${d.myMemberCode}`)
    }
  }

  const handleSendRequest = async (e: FormEvent) => {
    e.preventDefault()
    if (!codeInput.trim()) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await sendBuddyRequestFn({ data: { memberCode: codeInput.trim() } })
      setCodeInput('')
      setNotice('Buddy request sent.')
      void qc.invalidateQueries({ queryKey: ['member-buddies'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request.')
    } finally {
      setBusy(false)
    }
  }

  const handleRespond = async (
    connectionId: string,
    action: 'accept' | 'decline' | 'block' | 'remove'
  ) => {
    setError(null)
    setNotice(null)
    try {
      await respondBuddyRequestFn({ data: { connectionId, action } })
      if ((action === 'block' || action === 'remove') && activeBuddy?.connectionId === connectionId) {
        setActiveBuddy(null)
      }
      void qc.invalidateQueries({ queryKey: ['member-buddies'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.')
    }
  }

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeBuddy || !draft.trim()) return
    const text = draft.trim()
    const connectionId = activeBuddy.connectionId
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const optimistic: BuddyMessageRow = {
      id: tempId,
      connectionId,
      senderMembershipId: myId ?? '',
      body: text,
      createdAt: new Date().toISOString(),
    }

    setDraft('')
    setError(null)
    qc.setQueryData<BuddyMessageRow[]>(
      ['buddy-messages', connectionId],
      (prev = []) => [...prev, optimistic]
    )

    try {
      const saved = await sendBuddyMessageFn({
        data: { connectionId, body: text },
      })
      qc.setQueryData<BuddyMessageRow[]>(
        ['buddy-messages', connectionId],
        (prev = []) => {
          const withoutTemp = prev.filter((m) => m.id !== tempId)
          return withoutTemp.some((m) => m.id === saved.id)
            ? withoutTemp
            : [...withoutTemp, saved]
        }
      )
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'new_message',
        payload: saved,
      })
      void qc.invalidateQueries({ queryKey: ['member-buddies'] })
    } catch (err) {
      qc.setQueryData<BuddyMessageRow[]>(
        ['buddy-messages', connectionId],
        (prev = []) => prev.filter((m) => m.id !== tempId)
      )
      setDraft(text)
      setError(err instanceof Error ? err.message : 'Unable to send message.')
    }
  }

  return (
    <AppShell role="member">
      <div className="mx-auto max-w-md">
        {activeBuddy ? (
          /* 1-on-1 Live Chat View (edge-to-edge DM style on OLED black) */
          <div className="flex h-[calc(100dvh-10.5rem)] min-h-[380px] flex-col">
            <div
              className="flex items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: 'rgba(255,255,255,0.08)' }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBuddy(null)
                    void qc.invalidateQueries({ queryKey: ['member-buddies'] })
                  }}
                  aria-label="Back to messages"
                  className="rounded-full p-1.5 hover:bg-white/10"
                  style={{ color: 'var(--fc-ink)' }}
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <AvatarCircle name={activeBuddy.displayName} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[15px] font-semibold leading-tight">
                      {activeBuddy.displayName}
                    </p>
                    {activeBuddy.peerRole === 'owner' && (
                      <span className="shrink-0 rounded-full bg-[#ff540d]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#ff942b]">
                        Owner
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[10px]" style={{ color: 'var(--fc-ink-faint)' }}>
                    {activeBuddy.memberCode}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleRespond(activeBuddy.connectionId, 'remove')}
                  title="Remove buddy"
                  className="rounded-full p-2 hover:bg-white/10"
                  style={{ color: 'var(--fc-ink-soft)' }}
                >
                  <UserMinus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRespond(activeBuddy.connectionId, 'block')}
                  title="Block member"
                  className="rounded-full p-2 hover:bg-white/10"
                  style={{ color: '#f04438' }}
                >
                  <Ban className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto py-4">
              {messagesQuery.isLoading ? (
                <p className="pt-8 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  Loading messages…
                </p>
              ) : messagesQuery.data && messagesQuery.data.length > 0 ? (
                messagesQuery.data.map((m) => {
                  const mine = m.senderMembershipId === myId
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-[20px] px-3.5 py-2 text-[14px] leading-snug transition-opacity ${
                          m.id.startsWith('temp-') ? 'opacity-70' : 'opacity-100'
                        }`}
                        style={
                          mine
                            ? { background: '#ffffff', color: '#000000' }
                            : { background: '#1c1c1e', color: '#f5f6f8' }
                        }
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <p className="mt-1 text-[9px] tabular-nums opacity-55">
                          {formatManilaTime(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  )
                })
              ) : (
                <p className="pt-12 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  No messages yet. Say hi!
                </p>
              )}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-2">
              <input
                type="text"
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Message..."
                className="flex-1 rounded-full border border-white/15 bg-[#141414] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--fc-ink)] outline-none focus:border-white/30 placeholder:text-[var(--fc-ink-faint)]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff540d] text-white transition-opacity disabled:opacity-35"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        ) : view === 'requests' ? (
          /* Requests & Add-by-Code View */
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setView('inbox')
                    setError(null)
                    setNotice(null)
                  }}
                  aria-label="Back to messages"
                  className="rounded-full p-1.5 hover:bg-white/10"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <h1 className="fc-display text-xl">Requests</h1>
              </div>
              {d?.myMemberCode && (
                <button
                  type="button"
                  onClick={() => void handleCopyMyCode()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#141414] px-3 py-1.5 font-mono text-[11px] font-semibold"
                >
                  <span>{d.myMemberCode}</span>
                  {copiedCode ? (
                    <Check className="h-3 w-3 text-[#ff540d]" />
                  ) : (
                    <Copy className="h-3 w-3" style={{ color: 'var(--fc-ink-soft)' }} />
                  )}
                </button>
              )}
            </div>

            {d && d.hasGym === false && (
              <div className="fc-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
                <span style={{ color: 'var(--fc-ink-soft)' }}>
                  Join a gym to connect with buddies.
                </span>
                <Link
                  to="/member"
                  className="font-semibold underline underline-offset-2"
                  style={{ color: 'var(--heat-80)' }}
                >
                  Join with code
                </Link>
              </div>
            )}

            <form onSubmit={handleSendRequest} className="flex gap-2">
              <input
                type="text"
                disabled={d?.hasGym === false}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Member code (e.g. MEM-7A8166)"
                className="flex-1 rounded-full border border-white/15 bg-[#141414] px-4 py-2.5 font-mono text-[16px] sm:text-xs uppercase text-[var(--fc-ink)] outline-none focus:border-white/30 placeholder:font-sans placeholder:normal-case placeholder:text-[var(--fc-ink-faint)] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || !codeInput.trim() || d?.hasGym === false}
                className="fc-action-btn rounded-full px-5 py-2.5 text-xs font-bold whitespace-nowrap disabled:opacity-50"
              >
                {busy ? 'Sending…' : 'Add'}
              </button>
            </form>

            {error && (
              <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/90">
                {notice}
              </p>
            )}

            {/* Incoming */}
            {d && d.incoming.length > 0 && (
              <div className="space-y-1">
                <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--fc-ink-soft)' }}>
                  Incoming · {d.incoming.length}
                </p>
                {d.incoming.map((r) => (
                  <div key={r.connectionId} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <AvatarCircle name={r.displayName} />
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold">{r.displayName}</p>
                        <p className="font-mono text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                          {r.memberCode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRespond(r.connectionId, 'accept')}
                        className="rounded-full bg-[#ff540d] px-3.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRespond(r.connectionId, 'decline')}
                        aria-label="Decline"
                        className="rounded-full bg-white/10 p-1.5 text-white/70 hover:bg-white/15"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Sent */}
            {d && d.outgoing.length > 0 && (
              <div className="space-y-1">
                <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--fc-ink-soft)' }}>
                  Sent · {d.outgoing.length}
                </p>
                {d.outgoing.map((r) => (
                  <div key={r.connectionId} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <AvatarCircle name={r.displayName} />
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold">{r.displayName}</p>
                        <p className="text-[12px]" style={{ color: 'var(--fc-ink-soft)' }}>
                          Pending
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRespond(r.connectionId, 'remove')}
                      className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/75"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Blocked */}
            {d && d.blocked.length > 0 && (
              <div className="space-y-1">
                <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--fc-ink-soft)' }}>
                  Blocked · {d.blocked.length}
                </p>
                {d.blocked.map((r) => (
                  <div key={r.connectionId} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <AvatarCircle name={r.displayName} />
                      <p className="truncate text-[14px] font-medium opacity-70">{r.displayName}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRespond(r.connectionId, 'remove')}
                      className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-medium"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}

            {d && d.incoming.length === 0 && d.outgoing.length === 0 && d.blocked.length === 0 && (
              <p className="py-6 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                No pending requests. Add a buddy by member code above.
              </p>
            )}
          </div>
        ) : (
          /* Instagram-style Messages Inbox on pure OLED black */
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-1">
              <h1 className="fc-display text-[22px] tracking-tight">Messages</h1>
              <button
                type="button"
                onClick={() => setView('requests')}
                className="flex items-center gap-1.5 text-[14px] font-medium transition-opacity hover:opacity-80"
                style={{ color: incomingCount > 0 ? '#ff540d' : 'var(--fc-ink-soft)' }}
              >
                <span>Requests</span>
                {incomingCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff540d] px-1.5 text-[10px] font-bold text-white">
                    {incomingCount}
                  </span>
                )}
              </button>
            </div>

            {d && d.hasGym === false && (
              <div className="fc-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
                <span style={{ color: 'var(--fc-ink-soft)' }}>
                  Not in a gym yet.
                </span>
                <Link
                  to="/member"
                  className="font-semibold underline underline-offset-2"
                  style={{ color: 'var(--heat-80)' }}
                >
                  Join with code
                </Link>
              </div>
            )}

            <div className="space-y-0.5">
              {buddiesQuery.isLoading ? (
                <p className="py-12 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  Loading messages…
                </p>
              ) : d && d.accepted.length > 0 ? (
                d.accepted.map((b) => {
                  const isUnreadStyle = Boolean(b.lastMessageFromPeer)
                  const preview = b.lastMessageBody || 'Tap to start chatting'
                  const rel = formatRelative(b.lastMessageAt || b.updatedAt)
                  return (
                    <button
                      key={b.connectionId}
                      type="button"
                      onClick={() => setActiveBuddy(b)}
                      className="flex w-full items-center gap-3.5 rounded-2xl px-1 py-2.5 text-left transition-colors active:bg-white/[0.06]"
                    >
                      <AvatarCircle name={b.displayName} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-[15px] font-semibold leading-snug text-white">
                            {b.displayName}
                          </p>
                          {b.peerRole === 'owner' && (
                            <span className="shrink-0 rounded-full bg-[#ff540d]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#ff942b]">
                              Owner
                            </span>
                          )}
                        </div>
                        <p
                          className={`truncate text-[13px] leading-snug ${
                            isUnreadStyle ? 'font-semibold text-white' : 'text-white/50'
                          }`}
                        >
                          {preview}
                          {rel && (
                            <span className="font-normal text-white/40"> · {rel}</span>
                          )}
                        </p>
                      </div>
                      {isUnreadStyle && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: '#ff540d' }}
                        />
                      )}
                    </button>
                  )
                })
              ) : (
                <div className="py-16 text-center space-y-3">
                  <p className="text-sm font-medium text-white/80">No messages yet</p>
                  <p className="text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    Add a gym buddy by member code to start chatting.
                  </p>
                  <button
                    type="button"
                    onClick={() => setView('requests')}
                    className="mt-1 rounded-full bg-[#ff540d] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Add by Member Code
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  )
}
