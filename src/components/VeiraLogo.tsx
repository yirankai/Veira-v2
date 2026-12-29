interface VeiraLogoProps {
  size?: number
  className?: string
  showWordmark?: boolean
}

/**
 * Veira orange architectural monogram:
 * Symmetric folded V separated by a precision diagonal miter cut
 * using the signature Veira heat-ramp palette (#FF540D -> #FF942B -> #FFD185).
 */
export function VeiraLogo({
  size = 28,
  className = '',
  showWordmark = false,
}: VeiraLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="veiraOrangeL" x1="6.5" y1="9.5" x2="24" y2="39.5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFB86C" />
            <stop offset="46%" stopColor="#FF540D" />
            <stop offset="100%" stopColor="#A62504" />
          </linearGradient>
          <linearGradient id="veiraOrangeR" x1="22" y1="39.5" x2="41.5" y2="9.5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E03E07" />
            <stop offset="52%" stopColor="#FF7A1F" />
            <stop offset="100%" stopColor="#FFD185" />
          </linearGradient>
        </defs>
        <path
          d="M6.5 9.5H16.2L24 29.2L19.9 39.5L6.5 9.5Z"
          fill="url(#veiraOrangeL)"
        />
        <path
          d="M16.2 9.5L24 29.2L19.9 39.5L13.4 17.5L16.2 9.5Z"
          fill="#5C0E05"
          fillOpacity="0.26"
        />
        <path
          d="M31.8 9.5H41.5L28.1 39.5H21.9L31.8 9.5Z"
          fill="url(#veiraOrangeR)"
        />
        <path
          d="M31.8 9.5H41.5L39.2 14.5H30.2L31.8 9.5Z"
          fill="#FFF4DB"
          fillOpacity="0.2"
        />
      </svg>
      {showWordmark && (
        <span className="font-bold tracking-[0.14em] uppercase leading-none">Veira</span>
      )}
    </span>
  )
}
