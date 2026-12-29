import { createMiddleware } from '@tanstack/react-start'
import { createServerSupabase } from '@/lib/supabase/server'
import { createAdminSupabase } from '@/lib/supabase/admin'
import type { GymRole } from '@/lib/standing'

export interface ActiveMembership {
  id: string
  gym_id: string
  user_id: string
  role: GymRole
  status: 'active' | 'frozen' | 'archived'
  member_code: string
  plan_name: string
  monthly_amount_php: number
  paid_through_date: string | null
  device_reset_requested_at: string | null
  gyms: {
    id: string
    slug: string
    name: string
    address: string
    grace_days: number
    floor_expiry_minutes: number
    default_monthly_php: number
    gcash_account_name: string | null
    gcash_number: string | null
    gcash_qr_path: string | null
    optional_lat: number | null
    optional_lng: number | null
    optional_max_meters: number | null
  }
}

export interface AuthContext {
  userId: string
  email: string | null
  membership: ActiveMembership | null
  privacyAcceptedAt: string | null
  deviceIdHash: string | null
}

/**
 * Auth middleware for every createServerFn.
 * Strictly validates auth via supabase.auth.getClaims() (never getSession()).
 */
export const authMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const supabase = createServerSupabase()
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims()

    const userId = claimsData?.claims?.sub
    if (claimsError || !userId || typeof userId !== 'string') {
      throw new Error('UNAUTHORIZED: Please sign in to continue.')
    }

    const email =
      typeof claimsData?.claims?.email === 'string'
        ? claimsData.claims.email
        : null

    const admin = createAdminSupabase()

    const [{ data: profile }, { data: membership }] = await Promise.all([
      admin
        .from('profiles')
        .select('privacy_accepted_at, device_id_hash')
        .eq('id', userId)
        .maybeSingle(),
      admin
        .from('gym_memberships')
        .select(
          `id, gym_id, user_id, role, status, member_code, plan_name, monthly_amount_php, paid_through_date, device_reset_requested_at,
           gyms (id, slug, name, address, grace_days, floor_expiry_minutes, default_monthly_php, gcash_account_name, gcash_number, gcash_qr_path, optional_lat, optional_lng, optional_max_meters)`
        )
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ])

    return next({
      context: {
        userId,
        email,
        membership: (membership as unknown as ActiveMembership) ?? null,
        privacyAcceptedAt: profile?.privacy_accepted_at ?? null,
        deviceIdHash: profile?.device_id_hash ?? null,
      } satisfies AuthContext,
    })
  }
)

export function assertGymRole(
  membership: ActiveMembership | null,
  allowedRoles: GymRole[]
): ActiveMembership {
  if (!membership) {
    throw new Error('FORBIDDEN: No active gym membership found for this account.')
  }
  if (!allowedRoles.includes(membership.role)) {
    throw new Error(
      `FORBIDDEN: Requires role ${allowedRoles.join(' or ')}; current role is ${membership.role}.`
    )
  }
  return membership
}
