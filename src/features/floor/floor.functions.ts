import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import { sendDuesPingPush } from '@/server/push.server'
import { pingMemberSchema } from '@/lib/schemas'
import { computeStanding, formatPhp, STANDING_RANK, type FloorStanding, type WorkoutFocus } from '@/lib/standing'

export interface LiveFloorMember {
  checkin_id: string
  membership_id: string
  user_id: string
  member_code: string
  full_name: string
  nickname: string | null
  avatar_path: string | null
  plan_name: string
  monthly_amount_php: number
  paid_through_date: string | null
  checked_in_at: string
  expires_at: string
  extended_once: boolean
  source: 'qr_scan' | 'staff_manual' | 'offline_sync'
  standing: FloorStanding
  days_past_due: number
  has_pending_payment: boolean
  ping_sent_this_visit: boolean
  ping_sent_at: string | null
  workout_focus?: WorkoutFocus | null
}

export const getLiveFloorFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const staff = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    // Prefer Postgres RPC get_live_floor (Asia/Manila strict sorting)
    const { data, error } = await admin.rpc('get_live_floor', {
      p_gym_id: staff.gym_id,
    })

    if (error) {
      throw new Error(`Failed to load live floor: ${error.message}`)
    }

    const rawRows = (data ?? []) as LiveFloorMember[]
    const checkinIds = rawRows.map((r) => r.checkin_id)
    const focusMap = new Map<string, WorkoutFocus>()

    if (checkinIds.length > 0) {
      const { data: focusLogs } = await admin
        .from('audit_logs')
        .select('target_id, metadata')
        .eq('gym_id', staff.gym_id)
        .eq('action', 'checkin.qr')
        .in('target_id', checkinIds)

      for (const log of focusLogs ?? []) {
        const meta = log.metadata as Record<string, unknown> | null
        const wf = meta?.workout_focus
        if (
          log.target_id &&
          (wf === 'upper' || wf === 'lower' || wf === 'cardio' || wf === 'full_body')
        ) {
          focusMap.set(String(log.target_id), wf)
        }
      }
    }

    const rows = rawRows.map((r) => ({
      ...r,
      monthly_amount_php: Number(r.monthly_amount_php),
      days_past_due: Number(r.days_past_due),
      workout_focus: r.workout_focus ?? focusMap.get(r.checkin_id) ?? null,
    }))

    rows.sort((a, b) => {
      const rankDiff = STANDING_RANK[a.standing] - STANDING_RANK[b.standing]
      if (rankDiff !== 0) return rankDiff
      if (b.days_past_due !== a.days_past_due) return b.days_past_due - a.days_past_due
      return new Date(a.checked_in_at).getTime() - new Date(b.checked_in_at).getTime()
    })

    return {
      gymId: staff.gym_id,
      gymName: staff.gyms.name,
      gymSlug: staff.gyms.slug,
      floor: rows,
    }
  })

export const pingMemberFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => pingMemberSchema.parse(input))
  .handler(async ({ data, context }) => {
    const staff = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: checkin, error: checkinErr } = await admin
      .from('floor_checkins')
      .select(
        `id, gym_id, membership_id,
         gym_memberships!inner(id, user_id, monthly_amount_php, paid_through_date,
           gyms!inner(name, grace_days, gcash_account_name, gcash_number))`
      )
      .eq('id', data.checkinId)
      .eq('gym_id', staff.gym_id)
      .single()

    if (checkinErr || !checkin) {
      throw new Error('NOT_FOUND: Active floor check-in not found.')
    }

    const mem = Array.isArray(checkin.gym_memberships)
      ? checkin.gym_memberships[0]
      : checkin.gym_memberships
    const gym = Array.isArray(mem.gyms) ? mem.gyms[0] : mem.gyms

    const { data: pendingPayment } = await admin
      .from('payment_records')
      .select('id')
      .eq('membership_id', mem.id)
      .eq('verification_status', 'pending_verification')
      .limit(1)
      .maybeSingle()

    const standing = computeStanding({
      paidThroughDate: mem.paid_through_date,
      graceDays: gym.grace_days,
      hasPendingPayment: Boolean(pendingPayment),
    })

    if (standing.standing === 'paid') {
      throw new Error('PING_BLOCKED: This member is already paid.')
    }
    if (standing.standing === 'pending_verification') {
      throw new Error(
        'PING_BLOCKED: Member already submitted payment proof awaiting verification.'
      )
    }

    const overduePhrase =
      standing.daysPastDue >= 999
        ? 'currently unpaid'
        : `${standing.daysPastDue} day${standing.daysPastDue === 1 ? '' : 's'} past due`

    const gcashLine = gym.gcash_number
      ? `GCash: ${gym.gcash_account_name || gym.name} (${gym.gcash_number}).`
      : 'Please see the front desk for GCash / QR Ph details.'

    const message =
      data.customMessage?.trim() ||
      `Hi! Friendly reminder from ${gym.name}: your membership (${formatPhp(
        Number(mem.monthly_amount_php)
      )}) is ${overduePhrase}. ${gcashLine} Submit your ref in Veira once sent. Salamat!`

    // Enforce uq_one_ping_per_visit BEFORE attempting push send
    const { data: pingRow, error: pingErr } = await admin
      .from('payment_pings')
      .insert({
        gym_id: staff.gym_id,
        membership_id: mem.id,
        checkin_id: checkin.id,
        sent_by: context.userId,
        channel: 'web_push',
        message,
        delivery_status: 'queued',
      })
      .select('id, sent_at')
      .single()

    if (pingErr) {
      if (pingErr.code === '23505') {
        throw new Error('ALREADY_PINGED: A reminder was already sent for this visit.')
      }
      throw new Error(`Could not record ping: ${pingErr.message}`)
    }

    const pushResult = await sendDuesPingPush(mem.user_id, {
      title: `${gym.name} · Gentle Reminder`,
      body: message,
      url: '/member/buddies',
      tag: 'dues-ping',
    })

    await admin
      .from('payment_pings')
      .update({
        delivery_status: pushResult.sent > 0 ? 'delivered' : 'in_app_only',
        channel: pushResult.sent > 0 ? 'web_push' : 'in_app',
      })
      .eq('id', pingRow.id)

    // Also deliver the ping directly into Messages with the Gym Owner as sender
    try {
      // Always send as the signed-in owner when an owner clicks Ping;
      // if staff clicks Ping, fall back to the newest active owner (not legacy seed).
      let ownerSenderId = staff.id
      if (staff.role !== 'owner') {
        const { data: ownerMem } = await admin
          .from('gym_memberships')
          .select('id')
          .eq('gym_id', staff.gym_id)
          .eq('role', 'owner')
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        ownerSenderId = (ownerMem?.id as string | undefined) || staff.id
      }
      if (ownerSenderId && ownerSenderId !== mem.id) {
        const { data: existingConn } = await admin
          .from('buddy_connections')
          .select('id, status')
          .eq('gym_id', staff.gym_id)
          .or(
            `and(requester_membership_id.eq.${ownerSenderId},addressee_membership_id.eq.${mem.id}),and(requester_membership_id.eq.${mem.id},addressee_membership_id.eq.${ownerSenderId})`
          )
          .maybeSingle()

        let connectionId: string | null = null
        if (existingConn) {
          connectionId = existingConn.id as string
          if (existingConn.status !== 'accepted') {
            await admin
              .from('buddy_connections')
              .update({
                status: 'accepted',
                blocked_by_membership_id: null,
                updated_at: new Date().toISOString(),
              })
              .eq('id', connectionId)
          }
        } else {
          const { data: createdConn } = await admin
            .from('buddy_connections')
            .insert({
              gym_id: staff.gym_id,
              requester_membership_id: ownerSenderId,
              addressee_membership_id: mem.id,
              status: 'accepted',
            })
            .select('id')
            .single()
          connectionId = (createdConn?.id as string | undefined) ?? null
        }

        if (connectionId) {
          const safeBody = message.trim().slice(0, 500)
          await admin.from('buddy_messages').insert({
            gym_id: staff.gym_id,
            connection_id: connectionId,
            sender_membership_id: ownerSenderId,
            body: safeBody,
          })
          await admin
            .from('buddy_connections')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', connectionId)
        }
      }
    } catch {
      // Do not fail payment ping if Messages tables are not migrated yet
    }

    await admin.from('audit_logs').insert({
      gym_id: staff.gym_id,
      actor_id: context.userId,
      action: 'ping.sent',
      target_type: 'floor_checkins',
      target_id: checkin.id,
      metadata: {
        membership_id: mem.id,
        standing: standing.standing,
        days_past_due: standing.daysPastDue,
        push_sent: pushResult.sent,
        push_removed: pushResult.removed,
      },
    })

    return {
      ok: true,
      pingId: pingRow.id,
      sentAt: pingRow.sent_at,
      pushResult,
      message,
    }
  })


const pingMemberDirectSchema = z.object({
  membershipId: z.string().uuid(),
  customMessage: z.string().trim().max(240).optional(),
})

/**
 * Ping any member directly from the Members list — even when they are NOT checked in.
 * Sends a Web Push notification (tapping opens /member/buddies) AND delivers directly
 * into Messages with the Gym Owner as sender.
 */
export const pingMemberDirectFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => pingMemberDirectSchema.parse(input))
  .handler(async ({ data, context }) => {
    const staff = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: mem, error: memErr } = await admin
      .from('gym_memberships')
      .select(
        `id, gym_id, user_id, monthly_amount_php, paid_through_date,
         gyms!inner(name, grace_days, gcash_account_name, gcash_number)`
      )
      .eq('id', data.membershipId)
      .eq('gym_id', staff.gym_id)
      .single()

    if (memErr || !mem) {
      throw new Error('NOT_FOUND: Member not found in your gym.')
    }
    if (mem.user_id === context.userId) {
      throw new Error('PING_BLOCKED: You cannot ping your own account.')
    }

    const gym = Array.isArray(mem.gyms) ? mem.gyms[0] : mem.gyms

    const { data: pendingPayment } = await admin
      .from('payment_records')
      .select('id')
      .eq('membership_id', mem.id)
      .eq('verification_status', 'pending_verification')
      .limit(1)
      .maybeSingle()

    const standing = computeStanding({
      paidThroughDate: mem.paid_through_date,
      graceDays: gym.grace_days,
      hasPendingPayment: Boolean(pendingPayment),
    })

    const overduePhrase =
      standing.daysPastDue >= 999
        ? 'currently unpaid'
        : standing.daysPastDue > 0
          ? `${standing.daysPastDue} day${standing.daysPastDue === 1 ? '' : 's'} past due`
          : 'due soon'

    const gcashLine = gym.gcash_number
      ? `GCash: ${gym.gcash_account_name || gym.name} (${gym.gcash_number}).`
      : 'Please see the front desk for GCash / QR Ph details.'

    const message =
      data.customMessage?.trim() ||
      (standing.standing === 'paid'
        ? `Hi! Message from ${gym.name}: checking in on your membership. See you at the gym!`
        : `Hi! Friendly reminder from ${gym.name}: your membership (${formatPhp(
            Number(mem.monthly_amount_php)
          )}) is ${overduePhrase}. ${gcashLine} Submit your ref in Veira once sent. Salamat!`)

    // Send phone Web Push notification pointing straight to Messages
    const pushResult = await sendDuesPingPush(mem.user_id, {
      title: `${gym.name} · Message from Owner`,
      body: message,
      url: '/member/buddies',
      tag: 'dues-ping',
    })

    // Deliver directly into Messages with the Gym Owner as sender
    try {
      // Always send as the signed-in owner when an owner clicks Ping;
      // if staff clicks Ping, fall back to the newest active owner (not legacy seed).
      let ownerSenderId = staff.id
      if (staff.role !== 'owner') {
        const { data: ownerMem } = await admin
          .from('gym_memberships')
          .select('id')
          .eq('gym_id', staff.gym_id)
          .eq('role', 'owner')
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        ownerSenderId = (ownerMem?.id as string | undefined) || staff.id
      }
      if (ownerSenderId && ownerSenderId !== mem.id) {
        const { data: existingConn } = await admin
          .from('buddy_connections')
          .select('id, status')
          .eq('gym_id', staff.gym_id)
          .or(
            `and(requester_membership_id.eq.${ownerSenderId},addressee_membership_id.eq.${mem.id}),and(requester_membership_id.eq.${mem.id},addressee_membership_id.eq.${ownerSenderId})`
          )
          .maybeSingle()

        let connectionId: string | null = null
        if (existingConn) {
          connectionId = existingConn.id as string
          if (existingConn.status !== 'accepted') {
            await admin
              .from('buddy_connections')
              .update({
                status: 'accepted',
                blocked_by_membership_id: null,
                updated_at: new Date().toISOString(),
              })
              .eq('id', connectionId)
          }
        } else {
          const { data: createdConn } = await admin
            .from('buddy_connections')
            .insert({
              gym_id: staff.gym_id,
              requester_membership_id: ownerSenderId,
              addressee_membership_id: mem.id,
              status: 'accepted',
            })
            .select('id')
            .single()
          connectionId = (createdConn?.id as string | undefined) ?? null
        }

        if (connectionId) {
          const safeBody = message.trim().slice(0, 500)
          await admin.from('buddy_messages').insert({
            gym_id: staff.gym_id,
            connection_id: connectionId,
            sender_membership_id: ownerSenderId,
            body: safeBody,
          })
          await admin
            .from('buddy_connections')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', connectionId)
        }
      }
    } catch {
      // Do not fail ping if Messages tables are unavailable
    }

    // Best-effort log to payment_pings (requires nullable checkin_id migration 0005)
    try {
      await admin.from('payment_pings').insert({
        gym_id: staff.gym_id,
        membership_id: mem.id,
        checkin_id: null,
        sent_by: context.userId,
        channel: pushResult.sent > 0 ? 'web_push' : 'in_app',
        message,
        delivery_status: pushResult.sent > 0 ? 'delivered' : 'in_app_only',
      })
    } catch {
      // Still succeeds via Push + Messages before migration 0005 is run
    }

    return {
      ok: true,
      pushResult,
      message,
    }
  })

export interface MemberFloorPulse {
  gymName: string
  hasGym?: boolean
  gymSlug: string
  insideNow: number
  crowdLevel: 'quiet' | 'moderate' | 'busy'
  todayTotal: number
  focusCounts: Record<WorkoutFocus, number>
  taggedTotal: number
  updatedAt: string
}

export const getMemberFloorPulseFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MemberFloorPulse> => {
    if (!context.membership) {
      return {
        hasGym: false,
        gymName: '',
        gymSlug: '',
        insideNow: 0,
        crowdLevel: 'quiet',
        todayTotal: 0,
        focusCounts: { upper: 0, lower: 0, cardio: 0, full_body: 0 },
        taggedTotal: 0,
        updatedAt: new Date().toISOString(),
      }
    }
    const member = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()
    const now = new Date()
    const nowIso = now.toISOString()

    // Strict Asia/Manila midnight start for today's check-in count
    const manilaDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    const manilaMidnightIso = `${manilaDateStr}T00:00:00+08:00`

    // Strictly anonymous counts only — zero profiles, zero payment data, zero PII
    const [{ data: activeRows, error: activeErr }, { count: todayCount }] = await Promise.all([
      admin
        .from('floor_checkins')
        .select('id')
        .eq('gym_id', member.gym_id)
        .is('checked_out_at', null)
        .gt('expires_at', nowIso),
      admin
        .from('floor_checkins')
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', member.gym_id)
        .gte('checked_in_at', manilaMidnightIso),
    ])

    if (activeErr) {
      throw new Error(`Failed to load floor pulse: ${activeErr.message}`)
    }

    const activeIds = (activeRows ?? []).map((r) => r.id as string)
    const focusCounts: Record<WorkoutFocus, number> = {
      upper: 0,
      lower: 0,
      cardio: 0,
      full_body: 0,
    }
    let taggedTotal = 0

    if (activeIds.length > 0) {
      const { data: focusLogs } = await admin
        .from('audit_logs')
        .select('target_id, metadata')
        .eq('gym_id', member.gym_id)
        .eq('action', 'checkin.qr')
        .in('target_id', activeIds)

      const seenCheckins = new Set<string>()
      for (const log of focusLogs ?? []) {
        const tid = log.target_id ? String(log.target_id) : null
        if (!tid || seenCheckins.has(tid)) continue
        const meta = log.metadata as Record<string, unknown> | null
        const wf = meta?.workout_focus
        if (wf === 'upper' || wf === 'lower' || wf === 'cardio' || wf === 'full_body') {
          seenCheckins.add(tid)
          focusCounts[wf] += 1
          taggedTotal += 1
        }
      }
    }

    const insideNow = activeIds.length
    const crowdLevel: MemberFloorPulse['crowdLevel'] =
      insideNow >= 12 ? 'busy' : insideNow >= 5 ? 'moderate' : 'quiet'

    return {
      hasGym: true,
      gymName: member.gyms.name,
      gymSlug: member.gyms.slug,
      insideNow,
      crowdLevel,
      todayTotal: todayCount ?? insideNow,
      focusCounts,
      taggedTotal,
      updatedAt: nowIso,
    }
  })
