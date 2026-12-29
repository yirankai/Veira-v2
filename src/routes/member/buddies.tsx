import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Check, Copy, MessageSquare, Send, UserMinus, X } from 'lucide-react'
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

function MemberBuddiesPage() {
  const qc = useQueryClient()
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
  })

  const messagesQuery = useQuery({
    queryKey: ['buddy-messages', activeBuddy?.connectionId],
    queryFn: () =>
      listBuddyMessagesFn({ data: { connectionId: activeBuddy!.connectionId } }),
    enabled: Boolean(activeBuddy),
    refetchInterval: activeBuddy ? 3_000 : false,
    refetchIntervalInBackground: false,
  })

  // Supabase Realtime live updates for the active chat thread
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

    // Clear input and render bubble immediately (0ms perceived latency)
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
      // Broadcast over WebSocket for near-instant peer delivery
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'new_message',
        payload: saved,
      })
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
      <div className="mx-auto max-w-md space-y-4">
        {activeBuddy ? (
          /* 1-on-1 Live Chat View */
          <div className="fc-card flex h-[calc(100vh-13rem)] min-h-[420px] flex-col overflow-hidden">
            <div
              className="flex items-center justify-between gap-2 border-b px-3.5 py-3"
              style={{ borderColor: 'var(--fc-rule)' }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveBuddy(null)}
                  aria-label="Back to buddies"
                  className="rounded-lg border p-1.5 hover:opacity-80"
                  style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{activeBuddy.displayName}</p>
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
                  className="rounded-lg p-1.5 hover:opacity-80"
                  style={{ color: 'var(--fc-ink-soft)' }}
                >
                  <UserMinus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRespond(activeBuddy.connectionId, 'block')}
                  title="Block member"
                  className="rounded-lg p-1.5 hover:opacity-80"
                  style={{ color: '#f04438' }}
                >
                  <Ban className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-4">
              {messagesQuery.isLoading ? (
                <p className="text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  Loading messages…
                </p>
              ) : messagesQuery.data && messagesQuery.data.length > 0 ? (
                messagesQuery.data.map((m) => {
                  const mine = m.senderMembershipId === myId
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed transition-opacity ${m.id.startsWith('temp-') ? 'opacity-70' : 'opacity-100'}`}
                        style={
                          mine
                            ? { background: 'var(--fc-action)', color: 'var(--fc-on-action)' }
                            : {
                                background: 'rgba(255,255,255,0.08)',
                                color: 'var(--fc-ink)',
                              }
                        }
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <p
                          className="mt-1 text-[9px] tabular-nums opacity-60"
                        >
                          {formatManilaTime(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  )
                })
              ) : (
                <p className="pt-8 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                  No messages yet. Say hi!
                </p>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2 border-t p-3"
              style={{ borderColor: 'var(--fc-rule)' }}
            >
              <input
                type="text"
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message..."
                className="flex-1 rounded-xl border border-[var(--fc-rule)] bg-black/40 px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--fc-ink)] outline-none focus:border-white/25 placeholder:text-[var(--fc-ink-faint)]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="fc-action-btn inline-flex h-9 w-9 shrink-0 items-center justify-center disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : (
          /* Buddies Directory (Opt-In Only) */
          <>
            <div className="flex items-center justify-between gap-3">
              <h1 className="fc-display text-2xl">Buddies</h1>
              {d?.myMemberCode && (
                <button
                  type="button"
                  onClick={() => void handleCopyMyCode()}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--fc-rule)',
                    background: 'var(--fc-raised-solid)',
                  }}
                >
                  <span>{d.myMemberCode}</span>
                  {copiedCode ? (
                    <Check className="h-3 w-3 text-emerald-400" />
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
                placeholder="Enter member code (e.g. IYT-102)"
                className="flex-1 rounded-xl border border-[var(--fc-rule)] bg-[var(--fc-raised-solid)] px-3.5 py-2.5 font-mono text-[16px] sm:text-xs uppercase text-[var(--fc-ink)] outline-none placeholder:font-sans placeholder:normal-case placeholder:text-[var(--fc-ink-faint)] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || !codeInput.trim() || d?.hasGym === false}
                className="fc-action-btn px-4 py-2.5 text-xs whitespace-nowrap disabled:opacity-50"
              >
                {busy ? 'Sending…' : 'Add'}
              </button>
            </form>

            {error && (
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {notice}
              </div>
            )}

            {/* Incoming Requests */}
            {d && d.incoming.length > 0 && (
              <div className="space-y-2">
                <p
                  className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{ color: 'var(--heat-80)' }}
                >
                  Requests · {d.incoming.length}
                </p>
                <div className="fc-card fc-hairline-list overflow-hidden">
                  {d.incoming.map((r) => (
                    <div key={r.connectionId} className="flex items-center justify-between gap-2 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{r.displayName}</p>
                        <p className="font-mono text-[10px]" style={{ color: 'var(--fc-ink-soft)' }}>
                          {r.memberCode}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRespond(r.connectionId, 'accept')}
                          className="fc-action-btn px-3 py-1.5 text-[11px]"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(r.connectionId, 'decline')}
                          aria-label="Decline"
                          className="rounded-lg border p-1.5"
                          style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(r.connectionId, 'block')}
                          aria-label="Block"
                          className="rounded-lg border p-1.5"
                          style={{ borderColor: 'var(--fc-rule)', color: '#f04438' }}
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Accepted Buddies */}
            <div className="space-y-2">
              <p
                className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: 'var(--fc-ink-soft)' }}
              >
                Connected · {d?.accepted.length ?? 0}
              </p>
              <div className="fc-card fc-hairline-list overflow-hidden">
                {buddiesQuery.isLoading ? (
                  <p className="px-4 py-6 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    Loading…
                  </p>
                ) : d && d.accepted.length > 0 ? (
                  d.accepted.map((b) => (
                    <button
                      key={b.connectionId}
                      type="button"
                      onClick={() => setActiveBuddy(b)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{b.displayName}</p>
                        <p className="font-mono text-[10px]" style={{ color: 'var(--fc-ink-soft)' }}>
                          {b.memberCode}
                        </p>
                      </div>
                      <MessageSquare className="h-4 w-4 shrink-0" style={{ color: 'var(--heat-80)' }} />
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-7 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
                    No buddies yet. Share your code above to connect.
                  </p>
                )}
              </div>
            </div>

            {/* Outgoing Pending */}
            {d && d.outgoing.length > 0 && (
              <div className="space-y-2">
                <p
                  className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{ color: 'var(--fc-ink-faint)' }}
                >
                  Sent · {d.outgoing.length}
                </p>
                <div className="fc-card fc-hairline-list overflow-hidden">
                  {d.outgoing.map((r) => (
                    <div key={r.connectionId} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <span className="font-mono" style={{ color: 'var(--fc-ink-soft)' }}>
                        {r.memberCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRespond(r.connectionId, 'remove')}
                        className="text-[11px] hover:underline"
                        style={{ color: 'var(--fc-ink-soft)' }}
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Blocked */}
            {d && d.blocked.length > 0 && (
              <div className="space-y-2">
                <p
                  className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{ color: 'var(--fc-ink-faint)' }}
                >
                  Blocked · {d.blocked.length}
                </p>
                <div className="fc-card fc-hairline-list overflow-hidden">
                  {d.blocked.map((r) => (
                    <div key={r.connectionId} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <span className="font-mono" style={{ color: 'var(--fc-ink-soft)' }}>
                        {r.memberCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRespond(r.connectionId, 'remove')}
                        className="text-[11px] hover:underline"
                        style={{ color: 'var(--heat-80)' }}
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  )
}
