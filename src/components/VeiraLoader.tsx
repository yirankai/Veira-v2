import { VeiraLogo } from './VeiraLogo'

interface VeiraLoaderProps {
  label?: string
}

/**
 * Minimal architectural loading screen for Veira.
 * No glowing blobs or bouncing spinners — just crisp hairline geometry and quiet typography.
 */
export function VeiraLoader({ label = 'SYNCING' }: VeiraLoaderProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#090A0C] px-7 py-8 text-[#F5F6F8]"
      role="status"
      aria-live="polite"
    >
      {/* Top quiet header */}
      <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">
        <span>Veira</span>
        <span className="font-mono tabular-nums">PHT</span>
      </div>

      {/* Center calm monogram + razor hairline */}
      <div className="flex flex-col items-center">
        <VeiraLogo size={56} />
        <div className="mt-7 h-px w-24 bg-white/15">
          <div className="h-full w-1/2 animate-pulse bg-[#F0B57E]" />
        </div>
      </div>

      {/* Bottom editorial colophon */}
      <div className="flex items-center justify-between border-t border-white/10 pt-3.5 text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">
        <span>{label}</span>
        <span className="font-mono">CEB</span>
      </div>
    </div>
  )
}
