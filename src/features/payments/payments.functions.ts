import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import {
  logCashPaymentSchema,
  submitPaymentProofSchema,
  verifyPaymentSchema,
} from '@/lib/schemas'
import { normalizePaymentRef } from '@/lib/standing'

export const submitPaymentProofFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => submitPaymentProofSchema.parse(input))
  .handler(async ({ data, context }) => {
    const membership = assertGymRole(context.membership, ['member', 'staff', 'owner'])
    const admin = createAdminSupabase()

    const normalizedRef =
      data.method === 'cash'
        ? data.rawRef?.trim()
          ? normalizePaymentRef(data.rawRef)
          : null
        : normalizePaymentRef(data.rawRef || '')

    if (data.method !== 'cash' && (!normalizedRef || normalizedRef.length < 4)) {
      throw new Error('INVALID_REF: Please enter your GCash/Maya/Bank reference number.')
    }

    const { data: inserted, error } = await admin
      .from('payment_records')
      .insert({
        gym_id: membership.gym_id,
        membership_id: membership.id,
        amount_php: data.amountPhp,
        months_covered: data.monthsCovered,
        method: data.method,
        raw_ref: data.rawRef?.trim() || null,
        normalized_ref: normalizedRef,
        proof_path: data.proofPath || null,
        verification_status: 'pending_verification',
        notes: data.notes?.trim() || null,
        logged_by: context.userId,
      })
      .select('id, verification_status, normalized_ref, created_at')
      .single()

    if (error) {
      if (error.code === '23505') {
        throw new Error(
          'DUPLICATE_REF: That reference number was already submitted for this gym. Please double-check your GCash receipt.'
        )
      }
      throw new Error(`Could not submit payment proof: ${error.message}`)
    }

    return { ok: true, payment: inserted }
  })

export const logCashPaymentFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => logCashPaymentSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = assertGymRole(context.membership, ['staff', 'owner'])
    const admin = createAdminSupabase()

    const canAutoVerify = actor.role === 'owner' && Boolean(data.autoVerify)

    const { data: target, error: targetErr } = await admin
      .from('gym_memberships')
      .select('id, gym_id')
      .eq('id', data.membershipId)
      .eq('gym_id', actor.gym_id)
      .single()

    if (targetErr || !target) {
      throw new Error('NOT_FOUND: Member not found in this gym.')
    }

    const { data: inserted, error } = await admin
      .from('payment_records')
      .insert({
        gym_id: actor.gym_id,
        membership_id: target.id,
        amount_php: data.amountPhp,
        months_covered: data.monthsCovered,
        method: 'cash',
        raw_ref: null,
        normalized_ref: null,
        verification_status: 'pending_verification',
        notes: data.notes?.trim() || 'Cash received at front desk',
        logged_by: context.userId,
      })
      .select('id, created_at')
      .single()

    if (error) {
      throw new Error(`Failed to log cash payment: ${error.message}`)
    }

    await admin.from('audit_logs').insert({
      gym_id: actor.gym_id,
      actor_id: context.userId,
      action: 'payment.cash_logged',
      target_type: 'payment_records',
      target_id: inserted.id,
      metadata: {
        membership_id: target.id,
        amount_php: data.amountPhp,
        months_covered: data.monthsCovered,
        auto_verify: canAutoVerify,
      },
    })

    if (canAutoVerify) {
      const { error: rpcErr } = await admin.rpc('verify_payment_and_extend', {
        p_payment_id: inserted.id,
        p_verifier_id: context.userId,
      })
      if (rpcErr) {
        throw new Error(`Cash logged but auto-verify failed: ${rpcErr.message}`)
      }
    }

    return { ok: true, paymentId: inserted.id, verified: canAutoVerify }
  })

export const verifyPaymentFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => verifyPaymentSchema.parse(input))
  .handler(async ({ data, context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { data: existing, error: fetchErr } = await admin
      .from('payment_records')
      .select('id, gym_id, membership_id, verification_status')
      .eq('id', data.paymentId)
      .eq('gym_id', owner.gym_id)
      .single()

    if (fetchErr || !existing) {
      throw new Error('NOT_FOUND: Payment record not found.')
    }

    if (data.decision === 'verify') {
      const { data: rpcRes, error: rpcErr } = await admin.rpc(
        'verify_payment_and_extend',
        {
          p_payment_id: existing.id,
          p_verifier_id: context.userId,
        }
      )
      if (rpcErr) throw new Error(rpcErr.message)
      return { ok: true, decision: 'verified' as const, result: rpcRes }
    }

    const { error: rejErr } = await admin
      .from('payment_records')
      .update({
        verification_status: 'rejected',
        verified_by: context.userId,
        verified_at: new Date().toISOString(),
        notes: data.reason?.trim() || 'Rejected by owner',
      })
      .eq('id', existing.id)
      .eq('verification_status', 'pending_verification')

    if (rejErr) throw new Error(rejErr.message)

    await admin.from('audit_logs').insert({
      gym_id: owner.gym_id,
      actor_id: context.userId,
      action: 'payment.rejected',
      target_type: 'payment_records',
      target_id: existing.id,
      metadata: {
        membership_id: existing.membership_id,
        reason: data.reason?.trim() || 'Rejected by owner',
      },
    })

    return { ok: true, decision: 'rejected' as const }
  })

export const getOwnerPaymentsFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { data, error } = await admin
      .from('payment_records')
      .select(
        `id, amount_php, months_covered, method, raw_ref, normalized_ref,
         verification_status, notes, created_at, verified_at,
         gym_memberships!inner(member_code, profiles(full_name, nickname))`
      )
      .eq('gym_id', owner.gym_id)
      .order('created_at', { ascending: false })
      .limit(200)

    if (error) throw new Error(error.message)

    const records = (data ?? []).map((row) => {
      const mem = Array.isArray(row.gym_memberships)
        ? row.gym_memberships[0]
        : row.gym_memberships
      const prof = Array.isArray(mem?.profiles) ? mem.profiles[0] : mem?.profiles
      return {
        id: row.id,
        memberCode: mem?.member_code ?? '',
        memberName: prof?.full_name ?? 'Member',
        amountPhp: Number(row.amount_php),
        monthsCovered: row.months_covered,
        method: row.method as 'cash' | 'gcash' | 'maya' | 'bank',
        rawRef: row.raw_ref,
        normalizedRef: row.normalized_ref,
        verificationStatus: row.verification_status as
          | 'pending_verification'
          | 'verified'
          | 'rejected',
        notes: row.notes,
        createdAt: row.created_at,
        verifiedAt: row.verified_at,
      }
    })

    // Detect any normalized_ref appearing more than once (duplicate alert)
    const refCounts = new Map<string, number>()
    for (const r of records) {
      if (r.normalizedRef) {
        refCounts.set(r.normalizedRef, (refCounts.get(r.normalizedRef) ?? 0) + 1)
      }
    }

    return records.map((r) => ({
      ...r,
      duplicateRefAlert: r.normalizedRef
        ? (refCounts.get(r.normalizedRef) ?? 0) > 1
        : false,
    }))
  })
