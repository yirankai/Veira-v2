import { createServerFn } from '@tanstack/react-start'
import { authMiddleware } from '@/server/auth-middleware'
import { createAdminSupabase } from '@/lib/supabase/admin'
import {
  deletePushSubscriptionSchema,
  savePushSubscriptionSchema,
} from '@/lib/schemas'

export const savePushSubscriptionFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => savePushSubscriptionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = createAdminSupabase()
    const { error } = await admin.from('push_subscriptions').upsert(
      {
        user_id: context.userId,
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
        user_agent: data.userAgent || null,
      },
      { onConflict: 'endpoint' }
    )
    if (error) throw new Error(`Failed to save push subscription: ${error.message}`)
    return { ok: true }
  })

export const deletePushSubscriptionFn = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: unknown) => deletePushSubscriptionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = createAdminSupabase()
    const { error } = await admin
      .from('push_subscriptions')
      .delete()
      .eq('user_id', context.userId)
      .eq('endpoint', data.endpoint)
    if (error) throw new Error(error.message)
    return { ok: true }
  })
