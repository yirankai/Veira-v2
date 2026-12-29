import { useEffect, useState } from 'react'
import { Scanner } from '@yudiel/react-qr-scanner'
import { Camera, AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@heroui/react'

interface QrScannerCardProps {
  onScan: (rawText: string) => void
  disabled?: boolean
}

function isBarcodeDetectorSupported(): boolean {
  if (typeof window === 'undefined') return false
  return 'BarcodeDetector' in window
}

/**
 * Pure camera QR decoder card — explicitly NO WebGL/Three.js mounted here
 * so budget Android phones in Cebu keep decoding responsive.
 */
export function QrScannerCard({ onScan, disabled = false }: QrScannerCardProps) {
  const [hasBarcodeApi, setHasBarcodeApi] = useState<boolean>(true)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    setHasBarcodeApi(isBarcodeDetectorSupported())
  }, [])

  return (
    <div className="space-y-4">
      {!hasBarcodeApi && (
        <div className="flex gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">Software QR mode active</p>
            <p className="mt-0.5 text-amber-200/80">
              Your browser lacks native BarcodeDetector. Keep your phone steady and hold the counter QR inside the box, or ask front desk for manual check-in.
            </p>
          </div>
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black aspect-square">
        {!cameraError ? (
          <Scanner
            onScan={(detected) => {
              if (disabled || paused) return
              const value = detected?.[0]?.rawValue
              if (value) {
                setPaused(true)
                onScan(value)
                window.setTimeout(() => setPaused(false), 2500)
              }
            }}
            onError={(err) => {
              const msg = err instanceof Error ? err.message : 'Camera permission denied or unavailable.'
              setCameraError(msg)
            }}
            constraints={{ facingMode: 'environment' }}
            paused={disabled || paused}
            styles={{
              container: { width: '100%', height: '100%' },
              video: { width: '100%', height: '100%', objectFit: 'cover' },
            }}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Camera className="h-8 w-8 text-slate-400" />
            <p className="text-sm font-medium text-white">Camera unavailable</p>
            <p className="text-xs text-slate-400">{cameraError}</p>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setCameraError(null)}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Retry Camera
            </Button>
          </div>
        )}

        <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-emerald-400/70" />
      </div>
    </div>
  )
}
