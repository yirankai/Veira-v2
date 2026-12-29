import webpush from 'web-push'
import { createAdminSupabase } from '@/lib/supabase/admin'

export interface PushPayload {
  title: string
  body: string
  url: string
  tag?: string
}

let vapidConfigured = false

function ensureVapid(): boolean {
  const pub = process.env.VITE_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@floorcheck.app'

  if (!pub || !priv) return false
  if (!vapidConfigured) {
    webpush.setVapidDetails(subject, pub, priv)
    vapidConfigured = true
  }
  return true
}

/**
 * Sends high-urgency Web Push notifications to all subscriptions for a user.
 * Automatically removes expired endpoints returning HTTP 404 or 410.
 */
export async function sendDuesPingPush(
  userId: string,
  payload: PushPayload
): Promise<{ sent: number; failed: number; removed: number; skippedReason?: string }> {
  if (!ensureVapid()) {
    return { sent: 0, failed: 0, removed: 0, skippedReason: 'VAPID_NOT_CONFIGURED' }
  }

  const admin = createAdminSupabase()
  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId)

  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0, removed: 0, skippedReason: 'NO_SUBSCRIPTIONS' }
  }

  let sent = 0
  let failed = 0
  let removed = 0

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        JSON.stringify({
          title: payload.title,
          body: payload.body,
          url: payload.url,
          tag: payload.tag || 'dues-ping',
        }),
        {
          TTL: 3600,
          urgency: 'high',
          topic: 'dues-ping',
        }
      )
      sent += 1
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0

      if (statusCode === 404 || statusCode === 410) {
        await admin.from('push_subscriptions').delete().eq('id', sub.id)
        removed += 1
      } else {
        failed += 1
      }
    }
  }

  return { sent, failed, removed }
}
