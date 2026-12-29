import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'

const sendRequestSchema = z.object({
  memberCode: z.string().trim().min(3).max(32),
})

const respondSchema = z.object({
  connectionId: z.string().uuid(),
  action: z.enum(['accept', 'decline', 'block', 'remove']),
})

const listMessagesSchema = z.object({
  connectionId: z.string().uuid(),
})

const sendMessageSchema = z.object({
  connectionId: z.string().uuid(),
  body: z.string().trim().min(1).max(500),
})

export interface BuddySummary {
  connectionId: string
  peerMembershipId: string
  displayName: string
  memberCode: string
  peerRole?: 'owner' | 'staff' | 'member'
  status: 'pending' | 'accepted' | 'blocked'
  updatedAt: string
  lastMessageBody?: string | null
  lastMessageAt?: string | null
  lastMessageFromPeer?: boolean
}

export interface BuddyMessageRow {
  id: string
  connectionId: string
  senderMembershipId: string
  body: string
  createdAt: string
}

function safeDisplayName(profile?: { nickname?: string | null; full_name?: string | null } | null): string {
  const nick = profile?.nickname?.trim()
  if (nick) return nick
  const full = profile?.full_name?.trim()
  if (full) return full.split(/\s+/)[0]
  return 'Member'
}

export const listBuddiesFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!context.membership) {
      return {
        hasGym: false as const,
        myMembershipId: null as string | null,
        myMemberCode: null as string | null,
        accepted: [] as BuddySummary[],
        incoming: [] as BuddySummary[],
        outgoing: [] as BuddySummary[],
        blocked: [] as BuddySummary[],
      }
    }
    const me = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: conns, error } = await admin
      .from('buddy_connections')
      .select(
        'id, requester_membership_id, addressee_membership_id, status, blocked_by_membership_id, updated_at'
      )
      .eq('gym_id', me.gym_id)
      .or(`requester_membership_id.eq.${me.id},addressee_membership_id.eq.${me.id}`)
      .order('updated_at', { ascending: false })

    if (error) {
      throw new Error(`Failed to load buddies: ${error.message}`)
    }

    const peerIds = Array.from(
      new Set(
        (conns ?? []).map((c) =>
          c.requester_membership_id === me.id
            ? (c.addressee_membership_id as string)
            : (c.requester_membership_id as string)
        )
      )
    )

    const peerMap = new Map<string, { displayName: string; memberCode: string; role: 'owner' | 'staff' | 'member' }>()
    if (peerIds.length > 0) {
      const { data: peers } = await admin
        .from('gym_memberships')
        .select('id, member_code, role, profiles(nickname, full_name)')
        .eq('gym_id', me.gym_id)
        .in('id', peerIds)

      for (const p of peers ?? []) {
        const prof = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
        peerMap.set(p.id as string, {
          displayName: safeDisplayName(prof),
          memberCode: p.member_code as string,
          role: (p.role as 'owner' | 'staff' | 'member') || 'member',
        })
      }
    }

    const accepted: BuddySummary[] = []
    const incoming: BuddySummary[] = []
    const outgoing: BuddySummary[] = []
    const blocked: BuddySummary[] = []

    for (const c of conns ?? []) {
      const isRequester = c.requester_membership_id === me.id
      const peerMembershipId = isRequester
        ? (c.addressee_membership_id as string)
        : (c.requester_membership_id as string)
      const peer = peerMap.get(peerMembershipId) ?? {
        displayName: 'Member',
        memberCode: '—',
        role: 'member' as const,
      }
      const item: BuddySummary = {
        connectionId: c.id as string,
        peerMembershipId,
        displayName: peer.displayName,
        memberCode: peer.memberCode,
        peerRole: peer.role,
        status: c.status as BuddySummary['status'],
        updatedAt: c.updated_at as string,
      }

      if (c.status === 'accepted') {
        accepted.push(item)
      } else if (c.status === 'pending') {
        if (isRequester) outgoing.push(item)
        else incoming.push(item)
      } else if (c.status === 'blocked' && c.blocked_by_membership_id === me.id) {
        blocked.push(item)
      }
    }

    // Fetch latest message preview per accepted buddy thread (single fast query)
    if (accepted.length > 0) {
      const acceptedIds = accepted.map((a) => a.connectionId)
      const { data: recentMsgs } = await admin
        .from('buddy_messages')
        .select('connection_id, sender_membership_id, body, created_at')
        .eq('gym_id', me.gym_id)
        .in('connection_id', acceptedIds)
        .order('created_at', { ascending: false })
        .limit(Math.max(acceptedIds.length * 4, 40))

      const latestByConn = new Map<
        string,
        { body: string; created_at: string; sender_membership_id: string }
      >()
      for (const m of recentMsgs ?? []) {
        const cid = m.connection_id as string
        if (!latestByConn.has(cid)) {
          latestByConn.set(cid, {
            body: m.body as string,
            created_at: m.created_at as string,
            sender_membership_id: m.sender_membership_id as string,
          })
        }
      }

      for (const a of accepted) {
        const last = latestByConn.get(a.connectionId)
        if (last) {
          a.lastMessageBody = last.body
          a.lastMessageAt = last.created_at
          a.lastMessageFromPeer = last.sender_membership_id !== me.id
        }
      }

      // Sort inbox by most recent message activity first
      accepted.sort((x, y) => {
        const tx = new Date(x.lastMessageAt || x.updatedAt).getTime()
        const ty = new Date(y.lastMessageAt || y.updatedAt).getTime()
        return ty - tx
      })
    }

    return {
      hasGym: true as const,
      myMembershipId: me.id as string | null,
      myMemberCode: me.member_code as string | null,
      accepted,
      incoming,
      outgoing,
      blocked,
    }
  })

export const sendBuddyRequestFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => sendRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const me = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()
    const code = data.memberCode.trim().toUpperCase().replace(/\s+/g, '')

    if (code === me.member_code.toUpperCase()) {
      throw new Error("You can't add your own member code.")
    }

    const { data: target, error: findErr } = await admin
      .from('gym_memberships')
      .select('id, member_code')
      .eq('gym_id', me.gym_id)
      .eq('status', 'active')
      .ilike('member_code', code)
      .maybeSingle()

    if (findErr) throw new Error(findErr.message)
    if (!target) {
      throw new Error('No active member with that code in your gym.')
    }

    const { data: existing } = await admin
      .from('buddy_connections')
      .select('id, status, requester_membership_id')
      .eq('gym_id', me.gym_id)
      .or(
        `and(requester_membership_id.eq.${me.id},addressee_membership_id.eq.${target.id}),and(requester_membership_id.eq.${target.id},addressee_membership_id.eq.${me.id})`
      )
      .maybeSingle()

    if (existing) {
      if (existing.status === 'accepted') throw new Error('Already connected as buddies.')
      if (existing.status === 'blocked') throw new Error('Unable to send a request to this member.')
      throw new Error('A buddy request is already pending.')
    }

    const { error: insertErr } = await admin.from('buddy_connections').insert({
      gym_id: me.gym_id,
      requester_membership_id: me.id,
      addressee_membership_id: target.id,
      status: 'pending',
    })

    if (insertErr) throw new Error(`Could not send request: ${insertErr.message}`)
    return { ok: true }
  })

export const respondBuddyRequestFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => respondSchema.parse(input))
  .handler(async ({ data, context }) => {
    const me = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: conn, error: findErr } = await admin
      .from('buddy_connections')
      .select('id, requester_membership_id, addressee_membership_id, status')
      .eq('id', data.connectionId)
      .eq('gym_id', me.gym_id)
      .maybeSingle()

    if (findErr || !conn) {
      throw new Error('Connection not found.')
    }

    const isRequester = conn.requester_membership_id === me.id
    const isAddressee = conn.addressee_membership_id === me.id
    if (!isRequester && !isAddressee) {
      throw new Error('FORBIDDEN: Not part of this connection.')
    }

    if (data.action === 'accept') {
      if (!isAddressee || conn.status !== 'pending') {
        throw new Error('Cannot accept this request.')
      }
      const { error } = await admin
        .from('buddy_connections')
        .update({ status: 'accepted', updated_at: new Date().toISOString() })
        .eq('id', conn.id)
      if (error) throw new Error(error.message)
      return { ok: true }
    }

    if (data.action === 'block') {
      const { error } = await admin
        .from('buddy_connections')
        .update({
          status: 'blocked',
          blocked_by_membership_id: me.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', conn.id)
      if (error) throw new Error(error.message)
      return { ok: true }
    }

    // decline or remove (unfriend / unblock)
    const { error } = await admin
      .from('buddy_connections')
      .delete()
      .eq('id', conn.id)
    if (error) throw new Error(error.message)
    return { ok: true }
  })

export const listBuddyMessagesFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((input: unknown) => listMessagesSchema.parse(input))
  .handler(async ({ data, context }): Promise<BuddyMessageRow[]> => {
    const me = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: conn } = await admin
      .from('buddy_connections')
      .select('id, status, requester_membership_id, addressee_membership_id')
      .eq('id', data.connectionId)
      .eq('gym_id', me.gym_id)
      .maybeSingle()

    if (
      !conn ||
      conn.status !== 'accepted' ||
      (conn.requester_membership_id !== me.id && conn.addressee_membership_id !== me.id)
    ) {
      throw new Error('FORBIDDEN: Not authorized to view this conversation.')
    }

    const { data: msgs, error } = await admin
      .from('buddy_messages')
      .select('id, connection_id, sender_membership_id, body, created_at')
      .eq('connection_id', conn.id)
      .order('created_at', { ascending: true })
      .limit(120)

    if (error) throw new Error(error.message)
    return (msgs ?? []).map((m) => ({
      id: m.id as string,
      connectionId: m.connection_id as string,
      senderMembershipId: m.sender_membership_id as string,
      body: m.body as string,
      createdAt: m.created_at as string,
    }))
  })

export const sendBuddyMessageFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => sendMessageSchema.parse(input))
  .handler(async ({ data, context }): Promise<BuddyMessageRow> => {
    const me = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: conn } = await admin
      .from('buddy_connections')
      .select('id, status, requester_membership_id, addressee_membership_id')
      .eq('id', data.connectionId)
      .eq('gym_id', me.gym_id)
      .maybeSingle()

    if (
      !conn ||
      conn.status !== 'accepted' ||
      (conn.requester_membership_id !== me.id && conn.addressee_membership_id !== me.id)
    ) {
      throw new Error('FORBIDDEN: Cannot message this member.')
    }

    const { data: inserted, error } = await admin
      .from('buddy_messages')
      .insert({
        gym_id: me.gym_id,
        connection_id: conn.id,
        sender_membership_id: me.id,
        body: data.body.trim(),
      })
      .select('id, connection_id, sender_membership_id, body, created_at')
      .single()

    if (error || !inserted) {
      throw new Error(error?.message || 'Failed to send message.')
    }

    return {
      id: inserted.id as string,
      connectionId: inserted.connection_id as string,
      senderMembershipId: inserted.sender_membership_id as string,
      body: inserted.body as string,
      createdAt: inserted.created_at as string,
    }
  })
