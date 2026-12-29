import crypto from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { authMiddleware } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import { completeOnboardingSchema } from '@/lib/schemas'

export const getMeFn = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const admin = createAdminSupabase()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, full_name, nickname, phone, avatar_path, privacy_accepted_at, privacy_version, device_bound_at')
      .eq('id', context.userId)
      .maybeSingle()

    return {
      userId: context.userId,
      email: context.email,
      role: context.membership?.role ?? null,
      membership: context.membership,
      profile,
      needsOnboarding: !profile?.privacy_accepted_at || !context.deviceIdHash,
    }
  })

/**
 * Saves profile info, R.A. 10173 privacy consent, and binds SHA-256 device_id_hash ONLY if NULL.
 */
export const completeOnboardingFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => completeOnboardingSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = createAdminSupabase()

    const { data: existing, error: fetchError } = await admin
      .from('profiles')
      .select('device_id_hash')
      .eq('id', context.userId)
      .single()

    if (fetchError) {
      throw new Error(`Unable to load profile: ${fetchError.message}`)
    }

    const incomingHash = crypto
      .createHash('sha256')
      .update(data.deviceToken)
      .digest('hex')

    const updatePayload: Record<string, string | null> = {
      full_name: data.fullName,
      nickname: data.nickname || null,
      phone: data.phone || null,
      avatar_path: data.avatarPath || null,
      privacy_accepted_at: new Date().toISOString(),
      privacy_version: data.privacyVersion,
      updated_at: new Date().toISOString(),
    }

    // Bind device strictly once — only if currently NULL
    if (!existing.device_id_hash) {
      updatePayload.device_id_hash = incomingHash
      updatePayload.device_bound_at = new Date().toISOString()
    } else if (existing.device_id_hash !== incomingHash) {
      throw new Error(
        'DEVICE_MISMATCH: This account is already bound to another phone. Ask the gym owner to approve a device reset.'
      )
    }

    const { error: updateError } = await admin
      .from('profiles')
      .update(updatePayload)
      .eq('id', context.userId)

    if (updateError) {
      throw new Error(`Failed to save onboarding details: ${updateError.message}`)
    }

    const role = context.membership?.role ?? 'member'
    return {
      ok: true,
      role,
      redirectTo: role === 'owner' ? '/owner' : role === 'staff' ? '/staff' : '/member',
      deviceBound: true,
    }
  })
