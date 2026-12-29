import { VeiraLogo } from './VeiraLogo'

interface VeiraLoaderProps {
  label?: string
  leaving?: boolean
}

export function VeiraLoader({ label = 'SYNCING', leaving = false }: VeiraLoaderProps) {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col justify-between bg-black px-7 py-8 text-[#F5F6F8] transition-opacity duration-300 ${
        leaving ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.22em] text-white/40 pt-[env(safe-area-inset-top)]">
        <span>Veira</span>
        <span className="font-mono tabular-nums">PHT</span>
      </div>

      <div className="flex flex-col items-center">
        <VeiraLogo size={56} />
        <div className="mt-7 h-px w-24 overflow-hidden bg-white/15">
          <div className="h-full w-1/2 animate-pulse bg-[#FF942B]" />
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-white/10 pt-3.5 pb-[env(safe-area-inset-bottom)] text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">
        <span>{label}</span>
        <span className="font-mono">CEB</span>
      </div>
    </div>
  )
}
