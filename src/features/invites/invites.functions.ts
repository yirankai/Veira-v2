import crypto from 'node:crypto'
import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { authMiddleware, assertGymRole } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function generateInviteCode(slug?: string | null): string {
  const prefixRaw = (slug || 'VR').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3)
  const prefix = prefixRaw || 'VR'
  const bytes = crypto.randomBytes(6)
  let part = ''
  for (let i = 0; i < 6; i++) {
    part += ALPHABET[bytes[i] % ALPHABET.length]
  }
  return `${prefix}-${part}`
}

const createInviteSchema = z.object({
  label: z.string().trim().max(80).optional().nullable(),
  expiresHours: z.number().int().min(1).max(720).default(48),
})

const revokeInviteSchema = z.object({
  inviteId: z.string().uuid(),
})

const redeemInviteSchema = z.object({
  code: z.string().trim().min(4).max(32),
})

export interface GymInviteRow {
  id: string
  code: string
  label: string | null
  role: 'member' | 'staff' | 'owner'
  expiresAt: string
  redeemedAt: string | null
  createdAt: string
  status: 'active' | 'used' | 'expired'
}

export const listGymInvitesFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<GymInviteRow[]> => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { data, error } = await admin
      .from('gym_invites')
      .select('id, code, label, role, expires_at, redeemed_at, created_at')
      .eq('gym_id', owner.gym_id)
      .order('created_at', { ascending: false })
      .limit(30)

    if (error) {
      throw new Error(`Failed to load invites: ${error.message}`)
    }

    const now = Date.now()
    return (data ?? []).map((row) => {
      const expiresMs = new Date(row.expires_at).getTime()
      const status: GymInviteRow['status'] = row.redeemed_at
        ? 'used'
        : expiresMs <= now
          ? 'expired'
          : 'active'
      return {
        id: row.id as string,
        code: row.code as string,
        label: (row.label as string | null) ?? null,
        role: row.role as GymInviteRow['role'],
        expiresAt: row.expires_at as string,
        redeemedAt: (row.redeemed_at as string | null) ?? null,
        createdAt: row.created_at as string,
        status,
      }
    })
  })

export const createGymInviteFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => createInviteSchema.parse(input))
  .handler(async ({ data, context }): Promise<GymInviteRow> => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()
    const expiresAt = new Date(Date.now() + data.expiresHours * 3600_000).toISOString()

    // Retry once on rare unique code collision
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateInviteCode(owner.gyms.slug)
      const { data: inserted, error } = await admin
        .from('gym_invites')
        .insert({
          gym_id: owner.gym_id,
          code,
          label: data.label || null,
          role: 'member',
          expires_at: expiresAt,
          created_by: context.userId,
        })
        .select('id, code, label, role, expires_at, redeemed_at, created_at')
        .single()

      if (!error && inserted) {
        return {
          id: inserted.id as string,
          code: inserted.code as string,
          label: (inserted.label as string | null) ?? null,
          role: inserted.role as GymInviteRow['role'],
          expiresAt: inserted.expires_at as string,
          redeemedAt: null,
          createdAt: inserted.created_at as string,
          status: 'active',
        }
      }
      if (error?.code !== '23505') {
        throw new Error(`Failed to create invite: ${error?.message || 'Unknown error'}`)
      }
    }

    throw new Error('Could not generate a unique invite code. Please try again.')
  })

export const revokeGymInviteFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => revokeInviteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const owner = assertGymRole(context.membership, ['owner'])
    const admin = createAdminSupabase()

    const { error } = await admin
      .from('gym_invites')
      .delete()
      .eq('id', data.inviteId)
      .eq('gym_id', owner.gym_id)
      .is('redeemed_at', null)

    if (error) {
      throw new Error(`Failed to revoke invite: ${error.message}`)
    }
    return { ok: true }
  })

export const redeemGymInviteFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => redeemInviteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = createAdminSupabase()
    const normalizedCode = data.code.trim().toUpperCase().replace(/\s+/g, '')
    const compactCode = normalizedCode.replace(/[^A-Z0-9]/g, '')
    const candidates = new Set<string>([normalizedCode])
    if (compactCode.length >= 6) {
      candidates.add(`${compactCode.slice(0, -6)}-${compactCode.slice(-6)}`)
    }

    const { data: invite, error: findErr } = await admin
      .from('gym_invites')
      .select('id, gym_id, code, role, expires_at, redeemed_at, gyms(name, slug)')
      .in('code', Array.from(candidates))
      .maybeSingle()

    if (findErr) {
      throw new Error(`Unable to verify invite code: ${findErr.message}`)
    }
    if (!invite) {
      throw new Error('Invalid invite code. Check the spelling with your gym owner.')
    }
    if (invite.redeemed_at) {
      throw new Error('This invite code has already been used. Ask your gym owner for a new one.')
    }
    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      throw new Error('This invite code has expired. Ask your gym owner for a fresh code.')
    }

    // Ensure profile row exists before creating membership
    await admin
      .from('profiles')
      .upsert(
        { id: context.userId, updated_at: new Date().toISOString() },
        { onConflict: 'id', ignoreDuplicates: true }
      )

    // Atomically claim the invite (prevents double-redeem race condition)
    const { data: claimed, error: claimErr } = await admin
      .from('gym_invites')
      .update({
        redeemed_by: context.userId,
        redeemed_at: new Date().toISOString(),
      })
      .eq('id', invite.id)
      .is('redeemed_at', null)
      .select('id')
      .maybeSingle()

    if (claimErr || !claimed) {
      throw new Error('This invite code was just used. Ask your gym owner for a new one.')
    }

    const memberCode = `MEM-${context.userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`
    const { error: memErr } = await admin.from('gym_memberships').upsert(
      {
        gym_id: invite.gym_id,
        user_id: context.userId,
        role: invite.role || 'member',
        status: 'active',
        member_code: memberCode,
      },
      { onConflict: 'gym_id,user_id', ignoreDuplicates: true }
    )

    if (memErr) {
      throw new Error(`Could not join gym: ${memErr.message}`)
    }

    const gym = Array.isArray(invite.gyms) ? invite.gyms[0] : invite.gyms
    return {
      ok: true,
      gymName: gym?.name ?? 'Gym',
      gymSlug: gym?.slug ?? '',
      role: (invite.role || 'member') as 'member' | 'staff' | 'owner',
    }
  })
