import crypto from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import {
  computeDailyPin,
  haversineMeters,
  signDeskQrToken,
  signStaticEntranceQrToken,
  STATIC_QR_VERSION,
  verifyDailyPin,
  verifyDeskQrToken,
  verifyStaticEntranceQrToken,
} from '@/server/qr-token.server'
import {
  extendOrCheckoutSchema,
  issueDeskQrSchema,
  scanCheckInSchema,
  staffManualCheckInSchema,
} from '@/lib/schemas'
import { computeStanding, getManilaEndOfDayIso, getManilaToday } from '@/lib/standing'

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export const issueDeskQrFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((input: unknown) => issueDeskQrSchema.parse(input))
  .handler(async ({ data, context }) => {
    const membership = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: gym, error: gymErr } = await admin
      .from('gyms')
      .select('id, slug, name')
      .eq('slug', data.gymSlug)
      .single()

    if (gymErr || !gym) {
      throw new Error('NOT_FOUND: Gym not found.')
    }
    if (gym.id !== membership.gym_id) {
      throw new Error('FORBIDDEN: Cannot issue QR for a different gym.')
    }

    const { data: secretRow, error: secretErr } = await admin
      .from('gym_qr_secrets')
      .select('hmac_secret')
      .eq('gym_id', gym.id)
      .single()

    if (secretErr || !secretRow?.hmac_secret) {
      throw new Error('QR_SECRET_MISSING: Desk QR secret not initialized.')
    }

    const now = new Date()
    const manilaDate = getManilaToday(now)
    const staticToken = signStaticEntranceQrToken(secretRow.hmac_secret, gym.id)
    const dailyPin = computeDailyPin(secretRow.hmac_secret, gym.id, manilaDate)
    const signed = signDeskQrToken(secretRow.hmac_secret, gym.id, now.getTime())
    return {
      gymId: gym.id,
      gymName: gym.name,
      gymSlug: gym.slug,
      staticToken,
      dailyPin,
      manilaDate,
      expiresAtIso: getManilaEndOfDayIso(now),
      token: signed.token,
      expiresInSec: signed.expiresInSec,
      issuedAt: now.toISOString(),
    }
  })

export const scanCheckInFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => scanCheckInSchema.parse(input))
  .handler(async ({ data, context }) => {
    const membership = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const [{ data: profile }, { data: secretRow }] = await Promise.all([
      admin
        .from('profiles')
        .select('device_id_hash')
        .eq('id', context.userId)
        .single(),
      admin
        .from('gym_qr_secrets')
        .select('hmac_secret')
        .eq('gym_id', membership.gym_id)
        .single(),
    ])

    const incomingHash = sha256Hex(data.deviceToken)
    if (!profile?.device_id_hash || profile.device_id_hash !== incomingHash) {
      throw new Error(
        'DEVICE_MISMATCH: This phone is not bound to your membership. Ask the owner to approve a device reset.'
      )
    }

    if (!secretRow?.hmac_secret) {
      throw new Error('QR_SECRET_MISSING: Contact front desk.')
    }

    const trimmedToken = data.qrToken.trim()
    const isStaticQr = trimmedToken.startsWith(`${STATIC_QR_VERSION}.`)
    if (isStaticQr) {
      const staticCheck = verifyStaticEntranceQrToken({
        token: trimmedToken,
        secret: secretRow.hmac_secret,
        expectedGymId: membership.gym_id,
      })
      if (!staticCheck.ok) {
        throw new Error(`QR_INVALID: ${staticCheck.reason}`)
      }
      if (!data.dailyPin) {
        throw new Error('DAILY_PIN_REQUIRED: Enter today’s 4-digit PIN posted at the front desk.')
      }
      const pinOk = verifyDailyPin({
        pin: data.dailyPin,
        secret: secretRow.hmac_secret,
        gymId: membership.gym_id,
        manilaDateYmd: getManilaToday(),
      })
      if (!pinOk) {
        throw new Error('DAILY_PIN_INVALID: Incorrect Daily PIN. Check the 4 digits at the counter.')
      }
    } else {
      const verified = verifyDeskQrToken({
        token: trimmedToken,
        secret: secretRow.hmac_secret,
        expectedGymId: membership.gym_id,
      })
      if (!verified.ok) {
        throw new Error(
          verified.reason === 'QR_EXPIRED'
            ? 'QR_EXPIRED: That QR code expired. Scan the entrance QR sticker and enter today’s PIN.'
            : `QR_INVALID: ${verified.reason}`
        )
      }
    }

    // Optional coarse location sanity check (only if gym configured lat/lng/max_meters AND caller sent coords)
    const gym = membership.gyms
    if (
      gym.optional_lat != null &&
      gym.optional_lng != null &&
      gym.optional_max_meters != null &&
      data.approxLat != null &&
      data.approxLng != null
    ) {
      const dist = haversineMeters(
        gym.optional_lat,
        gym.optional_lng,
        data.approxLat,
        data.approxLng
      )
      if (dist > gym.optional_max_meters) {
        throw new Error(
          'OUT_OF_RANGE: Scan appears too far from the gym entrance.'
        )
      }
    }

    const { data: pendingPayment } = await admin
      .from('payment_records')
      .select('id')
      .eq('membership_id', membership.id)
      .eq('verification_status', 'pending_verification')
      .limit(1)
      .maybeSingle()

    const standingRes = computeStanding({
      paidThroughDate: membership.paid_through_date,
      graceDays: gym.grace_days,
      hasPendingPayment: Boolean(pendingPayment),
    })

    const clientEventId = data.clientEventId || crypto.randomUUID()
    const now = new Date()
    const expiresAt = new Date(getManilaEndOfDayIso(now))

    const { data: inserted, error: insertErr } = await admin
      .from('floor_checkins')
      .upsert(
        {
          gym_id: membership.gym_id,
          membership_id: membership.id,
          checked_in_at: now.toISOString(),
          captured_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
          source: 'qr_scan',
          checked_in_by: context.userId,
          device_id_hash: incomingHash,
          standing_snapshot: standingRes.standing,
          overdue_days_snapshot: standingRes.daysPastDue,
          client_event_id: clientEventId,
        },
        { onConflict: 'client_event_id', ignoreDuplicates: true }
      )
      .select('id, checked_in_at, expires_at, extended_once')
      .maybeSingle()

    if (insertErr) {
      throw new Error(`Check-in failed: ${insertErr.message}`)
    }

    if (inserted?.id) {
      await admin.from('audit_logs').insert({
        gym_id: membership.gym_id,
        actor_id: context.userId,
        action: 'checkin.qr',
        target_type: 'floor_checkins',
        target_id: inserted.id,
        metadata: {
          membership_id: membership.id,
          standing: standingRes.standing,
          workout_focus: data.workoutFocus ?? null,
        },
      })
    }

    return {
      ok: true,
      checkin: inserted,
      standing: standingRes,
    }
  })

export const staffManualCheckInFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => staffManualCheckInSchema.parse(input))
  .handler(async ({ data, context }) => {
    const staff = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: target, error: targetErr } = await admin
      .from('gym_memberships')
      .select('id, gym_id, paid_through_date')
      .eq('id', data.membershipId)
      .eq('gym_id', staff.gym_id)
      .single()

    if (targetErr || !target) {
      throw new Error('NOT_FOUND: Member not found in this gym.')
    }

    const { data: pendingPayment } = await admin
      .from('payment_records')
      .select('id')
      .eq('membership_id', target.id)
      .eq('verification_status', 'pending_verification')
      .limit(1)
      .maybeSingle()

    const standingRes = computeStanding({
      paidThroughDate: target.paid_through_date,
      graceDays: staff.gyms.grace_days,
      hasPendingPayment: Boolean(pendingPayment),
    })

    const capturedAt = data.capturedAt ? new Date(data.capturedAt) : new Date()
    const expiresAt = new Date(getManilaEndOfDayIso(capturedAt))

    const { data: existingEvent } = await admin
      .from('floor_checkins')
      .select('id')
      .eq('client_event_id', data.clientEventId)
      .maybeSingle()

    if (existingEvent) {
      return { ok: true, deduped: true, checkinId: existingEvent.id, standing: standingRes }
    }

    const { data: inserted, error: insertErr } = await admin
      .from('floor_checkins')
      .insert({
        gym_id: staff.gym_id,
        membership_id: target.id,
        checked_in_at: new Date().toISOString(),
        captured_at: capturedAt.toISOString(),
        expires_at: expiresAt.toISOString(),
        source: data.source,
        checked_in_by: context.userId,
        standing_snapshot: standingRes.standing,
        overdue_days_snapshot: standingRes.daysPastDue,
        client_event_id: data.clientEventId,
      })
      .select('id')
      .single()

    if (insertErr) {
      if (insertErr.code === '23505') {
        return { ok: true, deduped: true, checkinId: null, standing: standingRes }
      }
      throw new Error(`Manual check-in failed: ${insertErr.message}`)
    }

    await admin.from('audit_logs').insert({
      gym_id: staff.gym_id,
      actor_id: context.userId,
      action: `checkin.${data.source}`,
      target_type: 'gym_memberships',
      target_id: target.id,
      metadata: {
        checkin_id: inserted.id,
        client_event_id: data.clientEventId,
        captured_at: capturedAt.toISOString(),
      },
    })

    return { ok: true, deduped: false, checkinId: inserted.id, standing: standingRes }
  })

export const extendOrCheckoutFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => extendOrCheckoutSchema.parse(input))
  .handler(async ({ data, context }) => {
    const membership = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: checkin, error } = await admin
      .from('floor_checkins')
      .select('id, gym_id, membership_id, expires_at, extended_once, checked_out_at')
      .eq('id', data.checkinId)
      .eq('gym_id', membership.gym_id)
      .single()

    if (error || !checkin) {
      throw new Error('NOT_FOUND: Check-in session not found.')
    }

    const isStaffOrOwner = membership.role === 'staff' || membership.role === 'owner'
    if (!isStaffOrOwner && checkin.membership_id !== membership.id) {
      throw new Error('FORBIDDEN: Cannot modify another member session.')
    }

    if (data.action === 'checkout') {
      const { error: updErr } = await admin
        .from('floor_checkins')
        .update({ checked_out_at: new Date().toISOString() })
        .eq('id', checkin.id)
      if (updErr) throw new Error(updErr.message)

      if (isStaffOrOwner && checkin.membership_id !== membership.id) {
        await admin.from('audit_logs').insert({
          gym_id: membership.gym_id,
          actor_id: context.userId,
          action: 'checkin.staff_removed',
          target_type: 'floor_checkins',
          target_id: checkin.id,
          metadata: { membership_id: checkin.membership_id },
        })
      }
      return { ok: true, action: 'checkout' as const }
    }

    // extend (+60 min, max 1 self-extend for members)
    if (!isStaffOrOwner && checkin.extended_once) {
      throw new Error('EXTEND_LIMIT: You can only extend your session once (+60 min).')
    }

    const newExpires = new Date(new Date(checkin.expires_at).getTime() + 60 * 60_000)
    const { error: extErr } = await admin
      .from('floor_checkins')
      .update({ expires_at: newExpires.toISOString(), extended_once: true })
      .eq('id', checkin.id)

    if (extErr) throw new Error(extErr.message)
    return { ok: true, action: 'extend' as const, expiresAt: newExpires.toISOString() }
  })

export const getMyLivePassFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const admin = createAdminSupabase()
    if (!context.membership) {
      const { data: profile } = await admin
        .from('profiles')
        .select('full_name, nickname, avatar_path')
        .eq('id', context.userId)
        .maybeSingle()

      return {
        hasGym: false as const,
        profile,
        membership: null,
        gym: null,
        standing: null,
        activeCheckin: null,
        pendingPayment: null,
        recentPings: [] as { id: string; message: string; sent_at: string }[],
      }
    }
    const membership = assertGymRole(context.membership, ['member', 'staff', 'owner'])

    const [{ data: profile }, { data: activeCheckin }, { data: pendingPayment }, { data: recentPings }] =
      await Promise.all([
        admin
          .from('profiles')
          .select('full_name, nickname, avatar_path')
          .eq('id', context.userId)
          .single(),
        admin
          .from('floor_checkins')
          .select('id, checked_in_at, expires_at, extended_once, source')
          .eq('membership_id', membership.id)
          .is('checked_out_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('checked_in_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('payment_records')
          .select('id, method, raw_ref, amount_php, created_at')
          .eq('membership_id', membership.id)
          .eq('verification_status', 'pending_verification')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('payment_pings')
          .select('id, message, sent_at')
          .eq('membership_id', membership.id)
          .order('sent_at', { ascending: false })
          .limit(2),
      ])

    const standing = computeStanding({
      paidThroughDate: membership.paid_through_date,
      graceDays: membership.gyms.grace_days,
      hasPendingPayment: Boolean(pendingPayment),
    })

    return {
      hasGym: true as const,
      profile,
      membership: {
        id: membership.id,
        memberCode: membership.member_code,
        planName: membership.plan_name,
        monthlyAmountPhp: Number(membership.monthly_amount_php),
        paidThroughDate: membership.paid_through_date,
      },
      gym: {
        name: membership.gyms.name,
        slug: membership.gyms.slug,
        gcashAccountName: membership.gyms.gcash_account_name,
        gcashNumber: membership.gyms.gcash_number,
        gcashQrPath: membership.gyms.gcash_qr_path,
      },
      standing,
      activeCheckin,
      pendingPayment,
      recentPings: recentPings ?? [],
    }
  })

export const searchMembersForCheckInFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const q = typeof input === 'object' && input && 'query' in input ? String((input as { query?: unknown }).query ?? '') : ''
    return { query: q.trim().slice(0, 80) }
  })
  .handler(async ({ data, context }) => {
    const staff = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const { data: rows, error } = await admin
      .from('gym_memberships')
      .select('id, member_code, plan_name, monthly_amount_php, paid_through_date, profiles(full_name, nickname)')
      .eq('gym_id', staff.gym_id)
      .eq('role', 'member')
      .eq('status', 'active')
      .order('member_code', { ascending: true })
      .limit(40)

    if (error) throw new Error(error.message)

    const term = data.query.toLowerCase()
    const filtered = (rows ?? [])
      .map((r) => {
        const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
        const standing = computeStanding({
          paidThroughDate: r.paid_through_date,
          graceDays: staff.gyms.grace_days,
        })
        return {
          membershipId: r.id,
          memberCode: r.member_code,
          fullName: prof?.full_name ?? 'Member',
          nickname: prof?.nickname ?? null,
          planName: r.plan_name,
          monthlyAmountPhp: Number(r.monthly_amount_php),
          standing: standing.standing,
          daysPastDue: standing.daysPastDue,
        }
      })
      .filter((m) =>
        !term
          ? true
          : m.fullName.toLowerCase().includes(term) ||
            (m.nickname?.toLowerCase().includes(term) ?? false) ||
            m.memberCode.toLowerCase().includes(term)
      )

    return filtered
  })
