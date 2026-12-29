import { useEffect, useState } from 'react'
import { Button } from '@heroui/react'
import { Bell, BellOff, Share } from 'lucide-react'
import { savePushSubscriptionFn } from './push.functions'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const out = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i++) {
    out[i] = rawData.charCodeAt(i)
  }
  return out
}

export function PushOptInBanner() {
  const [supported, setSupported] = useState(false)
  const [isIosNotStandalone, setIsIosNotStandalone] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission>('default')
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const ua = window.navigator.userAgent
    const isIos = /iPad|iPhone|iPod/.test(ua)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)

    setIsIosNotStandalone(isIos && !isStandalone)

    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
      setSupported(true)
      setPermission(Notification.permission)
    }
  }, [])

  const handleEnable = async () => {
    setLoading(true)
    setStatus(null)
    try {
      const vapidPublic = import.meta.env.VITE_VAPID_PUBLIC_KEY
      if (!vapidPublic) {
        setStatus('Push keys not configured on this environment yet.')
        return
      }
      const perm = await Notification.requestPermission()
      setPermission(perm)
      if (perm !== 'granted') {
        setStatus('Notifications were blocked. You can still see reminders inside your Live Pass.')
        return
      }

      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublic) as BufferSource,
      })

      const json = sub.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Browser returned an incomplete push subscription.')
      }

      await savePushSubscriptionFn({
        data: {
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
          userAgent: navigator.userAgent,
        },
      })
      setStatus('Payment reminders enabled on this phone.')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to enable push notifications.')
    } finally {
      setLoading(false)
    }
  }

  if (permission === 'granted' && !status) return null

  if (isIosNotStandalone) {
    return (
      <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 p-4 text-xs text-sky-100">
        <div className="flex items-start gap-2.5">
          <Share className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
          <div>
            <p className="font-semibold">Get gentle dues reminders on iPhone</p>
            <p className="mt-1 text-sky-200/80">
              Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>, open Veira from your home screen, then enable alerts.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (!supported) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121720] p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
          {permission === 'denied' ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        </div>
        <div>
          <p className="text-xs font-semibold text-white">Enable polite payment alerts</p>
          <p className="text-[11px] text-slate-400">
            {status || 'At most 1 reminder per gym visit with GCash details.'}
          </p>
        </div>
      </div>
      {permission !== 'granted' && (
        <Button size="sm" variant="primary" isPending={loading} onPress={handleEnable}>
          Enable
        </Button>
      )}
    </div>
  )
}
