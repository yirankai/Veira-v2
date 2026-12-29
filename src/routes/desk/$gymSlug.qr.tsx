import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'react-qr-code'
import {
  ArrowLeft,
  Check,
  Copy,
  Printer,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@heroui/react'
import { GymHeroScene3D } from '@/components/three/GymHeroScene3D'
import { ManilaLiveClock } from '@/components/LivePassBadge'
import { issueDeskQrFn } from '@/features/checkin/checkin.functions'

export const Route = createFileRoute('/desk/$gymSlug/qr')({
  component: DeskQrDisplayPage,
})

function DeskQrDisplayPage() {
  const { gymSlug } = Route.useParams()
  const [copied, setCopied] = useState(false)

  const qrQuery = useQuery({
    queryKey: ['desk-qr', gymSlug],
    queryFn: () => issueDeskQrFn({ data: { gymSlug } }),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

  const handleCopyPin = async () => {
    if (!qrQuery.data?.dailyPin) return
    try {
      await navigator.clipboard.writeText(qrQuery.data.dailyPin)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0b0c0e] px-4 py-8 print:bg-white print:text-black">
      <div className="print:hidden">
        <GymHeroScene3D accentHex="#ff540d" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-6 text-center">
        <div className="flex items-center justify-between text-xs text-slate-300 print:hidden">
          <Link
            to="/staff"
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 backdrop-blur hover:bg-white/15"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Floor Board
          </Link>
          <ManilaLiveClock className="rounded-lg bg-white/10 px-2.5 py-1.5 font-mono text-orange-300 backdrop-blur" />
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white print:text-black">
            {qrQuery.data?.gymName || 'Entrance Check-In'}
          </h1>
          <p className="text-xs text-slate-300 print:text-slate-600">
            Print this permanent entrance QR sticker and post today&apos;s 4-digit PIN at the counter.
          </p>
        </div>

        {/* High-contrast opaque pure-white padded printable QR sticker card */}
        <div className="mx-auto inline-flex flex-col items-center rounded-3xl bg-white p-8 shadow-2xl print:border print:border-slate-300 print:shadow-none">
          {qrQuery.data?.staticToken ? (
            <>
              <QRCode
                value={qrQuery.data.staticToken}
                size={240}
                level="M"
                bgColor="#ffffff"
                fgColor="#000000"
              />
              <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-slate-800">
                Scan to Check In
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Permanent entrance sticker · Ask desk for today&apos;s PIN
              </p>
            </>
          ) : qrQuery.isError ? (
            <div className="flex h-60 w-60 flex-col items-center justify-center gap-2 text-center text-slate-900">
              <p className="text-sm font-semibold">Sign in as Staff/Owner</p>
              <p className="text-xs text-slate-600">
                {qrQuery.error instanceof Error
                  ? qrQuery.error.message
                  : 'Unable to load entrance QR sticker.'}
              </p>
            </div>
          ) : (
            <div className="flex h-60 w-60 items-center justify-center text-slate-500">
              <RefreshCw className="h-6 w-6 animate-spin" />
            </div>
          )}
        </div>

        {/* Today's 4-digit Whiteboard Daily PIN (staff-visible, not printed) */}
        {qrQuery.data?.dailyPin && (
          <div className="mx-auto max-w-xs rounded-2xl border border-orange-500/30 bg-white/[0.06] p-4 backdrop-blur print:hidden">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-orange-300">
              Today&apos;s Whiteboard PIN · {qrQuery.data.manilaDate}
            </p>
            <div className="mt-2 flex items-center justify-center gap-3">
              <span className="font-mono text-3xl font-extrabold tracking-[0.28em] text-white tabular-nums">
                {qrQuery.data.dailyPin}
              </span>
              <button
                type="button"
                onClick={handleCopyPin}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
                aria-label="Copy Daily PIN"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Resets automatically at midnight (Asia/Manila)
            </p>
          </div>
        )}

        <div className="flex items-center justify-center gap-2 print:hidden">
          <Button
            size="sm"
            variant="secondary"
            onPress={() => window.print()}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print Sticker
          </Button>
        </div>

        <p className="inline-flex items-center gap-1 text-[11px] text-slate-400 print:hidden">
          <ShieldCheck className="h-3.5 w-3.5 text-orange-400" />
          Check-ins expire at midnight (PHT)
        </p>
      </div>
    </div>
  )
}
