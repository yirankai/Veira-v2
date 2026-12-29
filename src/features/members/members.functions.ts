import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import {
  approveDeviceResetSchema,
  updateGymSettingsSchema,
  updateMemberSchema,
} from '@/lib/schemas'
import { computeStanding, getManilaToday } from '@/lib/standing'

export const getOwnerSummaryFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const todayManila = getManilaToday()
    const startOfDayIso = `${todayManila}T00:00:00+08:00`

    // Build last 7 calendar days in Asia/Manila (oldest -> today)
    const todayDate = new Date(`${todayManila}T12:00:00+08:00`)
    const last7Days: Array<{ ymd: string; label: string }> = []
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(todayDate.getTime() - i * 86_400_000)
      const ymd = getManilaToday(d)
      const label = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila',
        weekday: 'short',
      }).format(d)
      last7Days.push({ ymd, label: i === 0 ? 'Today' : label.slice(0, 3) })
    }
    const startOf7DaysIso = `${last7Days[0].ymd}T00:00:00+08:00`

    const [
      { data: checkins7d },
      { data: pendingPayments },
      { data: allMemberships },
      { data: deviceResets },
      { data: auditLogs },
    ] = await Promise.all([
      admin
        .from('floor_checkins')
        .select('id, standing_snapshot, overdue_days_snapshot, checked_in_at')
        .eq('gym_id', owner.gym_id)
        .gte('checked_in_at', startOf7DaysIso),
      admin
        .from('payment_records')
        .select('id, membership_id, amount_php, method')
        .eq('gym_id', owner.gym_id)
        .eq('verification_status', 'pending_verification'),
      admin
        .from('gym_memberships')
        .select('id, role, status, monthly_amount_php, paid_through_date')
        .eq('gym_id', owner.gym_id)
        .eq('status', 'active'),
      admin
        .from('gym_memberships')
        .select('id')
        .eq('gym_id', owner.gym_id)
        .not('device_reset_requested_at', 'is', null),
      admin
        .from('audit_logs')
        .select('id, action, target_type, target_id, metadata, created_at')
        .eq('gym_id', owner.gym_id)
        .order('created_at', { ascending: false })
        .limit(15),
    ])

    const all7d = checkins7d ?? []
    const allToday = all7d.filter((c) => c.checked_in_at >= startOfDayIso)
    const overdueVisitsToday = allToday.filter(
      (c) => c.standing_snapshot === 'overdue'
    ).length
    const graceVisitsToday = allToday.filter(
      (c) => c.standing_snapshot === 'grace'
    ).length

    const weeklyMap = new Map<string, number>()
    for (const c of all7d) {
      const ymd = getManilaToday(new Date(c.checked_in_at))
      weeklyMap.set(ymd, (weeklyMap.get(ymd) ?? 0) + 1)
    }
    const weeklyCheckins = last7Days.map((day) => ({
      ymd: day.ymd,
      label: day.label,
      count: weeklyMap.get(day.ymd) ?? 0,
    }))

    const pendingTotalPhp = (pendingPayments ?? []).reduce(
      (sum, p) => sum + Number(p.amount_php),
      0
    )
    const pendingSet = new Set((pendingPayments ?? []).map((p) => p.membership_id))

    const memberRows = (allMemberships ?? []).filter((m) => m.role === 'member')
    const standingBreakdown = { paid: 0, pending: 0, grace: 0, overdue: 0 }
    let collectedPhp = 0
    let atRiskPhp = 0
    let expectedPhp = 0

    for (const m of memberRows) {
      const amt = Number(m.monthly_amount_php)
      expectedPhp += amt
      const res = computeStanding({
        paidThroughDate: m.paid_through_date,
        graceDays: owner.gyms.grace_days,
        hasPendingPayment: pendingSet.has(m.id),
      })
      if (res.standing === 'paid') {
        standingBreakdown.paid += 1
        collectedPhp += amt
      } else if (res.standing === 'pending_verification') {
        standingBreakdown.pending += 1
      } else if (res.standing === 'grace') {
        standingBreakdown.grace += 1
        atRiskPhp += amt
      } else {
        standingBreakdown.overdue += 1
        atRiskPhp += amt
      }
    }

    return {
      gymName: owner.gyms.name,
      gymSlug: owner.gyms.slug,
      dateManila: todayManila,
      totalCheckinsToday: allToday.length,
      registeredCount: memberRows.length,
      overdueVisitsToday,
      graceVisitsToday,
      pendingCount: (pendingPayments ?? []).length,
      pendingTotalPhp,
      deviceResetRequests: (deviceResets ?? []).length,
      monthlyDues: {
        expectedPhp,
        collectedPhp,
        pendingPhp: pendingTotalPhp,
        atRiskPhp,
      },
      weeklyCheckins,
      standingBreakdown,
      auditLogs: auditLogs ?? [],
    }
  })

export const getOwnerMembersFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const [{ data: rows, error }, { data: pendingRows }] = await Promise.all([
      admin
        .from('gym_memberships')
        .select(
          `id, user_id, role, status, member_code, plan_name, monthly_amount_php,
           paid_through_date, device_reset_requested_at, created_at,
           profiles(full_name, nickname, phone, device_bound_at)`
        )
        .eq('gym_id', owner.gym_id)
        .order('member_code', { ascending: true }),
      admin
        .from('payment_records')
        .select('membership_id')
        .eq('gym_id', owner.gym_id)
        .eq('verification_status', 'pending_verification'),
    ])

    if (error) throw new Error(error.message)

    const pendingSet = new Set((pendingRows ?? []).map((p) => p.membership_id))

    return (rows ?? []).map((r) => {
      const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
      const standing = computeStanding({
        paidThroughDate: r.paid_through_date,
        graceDays: owner.gyms.grace_days,
        hasPendingPayment: pendingSet.has(r.id),
      })
      return {
        membershipId: r.id,
        userId: r.user_id,
        role: r.role as 'owner' | 'staff' | 'member',
        status: r.status as 'active' | 'frozen' | 'archived',
        memberCode: r.member_code,
        fullName: prof?.full_name ?? 'Member',
        nickname: prof?.nickname ?? null,
        phone: prof?.phone ?? null,
        planName: r.plan_name,
        monthlyAmountPhp: Number(r.monthly_amount_php),
        paidThroughDate: r.paid_through_date,
        standing: standing.standing,
        daysPastDue: standing.daysPastDue,
        deviceBoundAt: prof?.device_bound_at ?? null,
        deviceResetRequestedAt: r.device_reset_requested_at,
      }
    })
  })

export const updateMemberFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => updateMemberSchema.parse(input))
  .handler(async ({ data, context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (data.status !== undefined) patch.status = data.status
    if (data.planName !== undefined) patch.plan_name = data.planName
    if (data.monthlyAmountPhp !== undefined) patch.monthly_amount_php = data.monthlyAmountPhp
    if (data.role !== undefined) patch.role = data.role

    const { error } = await admin
      .from('gym_memberships')
      .update(patch)
      .eq('id', data.membershipId)
      .eq('gym_id', owner.gym_id)

    if (error) throw new Error(error.message)

    await admin.from('audit_logs').insert({
      gym_id: owner.gym_id,
      actor_id: context.userId,
      action: 'member.updated',
      target_type: 'gym_memberships',
      target_id: data.membershipId,
      metadata: patch,
    })

    return { ok: true }
  })

export const approveDeviceResetFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => approveDeviceResetSchema.parse(input))
  .handler(async ({ data, context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { data: target, error: targetErr } = await admin
      .from('gym_memberships')
      .select('id, user_id')
      .eq('id', data.membershipId)
      .eq('gym_id', owner.gym_id)
      .single()

    if (targetErr || !target) {
      throw new Error('NOT_FOUND: Membership not found.')
    }

    const [{ error: profErr }, { error: memErr }] = await Promise.all([
      admin
        .from('profiles')
        .update({
          device_id_hash: null,
          device_bound_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', target.user_id),
      admin
        .from('gym_memberships')
        .update({
          device_reset_requested_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', target.id),
    ])

    if (profErr) throw new Error(profErr.message)
    if (memErr) throw new Error(memErr.message)

    await admin.from('audit_logs').insert({
      gym_id: owner.gym_id,
      actor_id: context.userId,
      action: 'device.reset_approved',
      target_type: 'profiles',
      target_id: target.user_id,
      metadata: { membership_id: target.id },
    })

    return { ok: true }
  })

export const getGymSettingsFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    return {
      id: owner.gyms.id,
      slug: owner.gyms.slug,
      name: owner.gyms.name,
      address: owner.gyms.address,
      graceDays: owner.gyms.grace_days,
      floorExpiryMinutes: owner.gyms.floor_expiry_minutes,
      defaultMonthlyPhp: Number(owner.gyms.default_monthly_php),
      gcashAccountName: owner.gyms.gcash_account_name,
      gcashNumber: owner.gyms.gcash_number,
      gcashQrPath: owner.gyms.gcash_qr_path,
    }
  })

export const updateGymSettingsFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => updateGymSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { error } = await admin
      .from('gyms')
      .update({
        ...(data.name ? { name: data.name } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        grace_days: data.graceDays,
        floor_expiry_minutes: data.floorExpiryMinutes,
        default_monthly_php: data.defaultMonthlyPhp,
        gcash_account_name: data.gcashAccountName ?? null,
        gcash_number: data.gcashNumber ?? null,
        gcash_qr_path: data.gcashQrPath ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', owner.gym_id)

    if (error) throw new Error(error.message)

    await admin.from('audit_logs').insert({
      gym_id: owner.gym_id,
      actor_id: context.userId,
      action: 'gym.settings_updated',
      target_type: 'gyms',
      target_id: owner.gym_id,
      metadata: {
        grace_days: data.graceDays,
        floor_expiry_minutes: data.floorExpiryMinutes,
        default_monthly_php: data.defaultMonthlyPhp,
      },
    })

    return { ok: true }
  })
